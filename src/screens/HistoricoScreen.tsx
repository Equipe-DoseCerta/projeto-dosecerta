import React, { useState, useEffect } from 'react'; 
import { 
  View, 
  Text, 
  StyleSheet, 
  FlatList, 
  TouchableOpacity, 
  Share, 
  Alert, 
  ActivityIndicator,
  DeviceEventEmitter,
  StatusBar,
} from 'react-native';
import { useNavigation, useIsFocused } from '@react-navigation/native';

import LinearGradient from 'react-native-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Medicamento, fetchMedicamentos, deleteMedicamento } from '../database/database';
import { contarAlarmesAtivos, listarProximosAlarmes } from '../services/alarmeService';

type FiltroPeriodo = 'todos' | 'mes' | 'trimestre';

// --- FUNÇÕES AUXILIARES ---

const formatarDosagem = (tipo: string, dosagem: string, unidade?: string) => {
  const tipoLower = tipo?.toLowerCase() || '';
  
  if (tipoLower === 'líquido') {
    return `${dosagem} ml`;
  }
  if (tipoLower === 'gotas') {
    return dosagem === '1' ? '1 gota' : `${dosagem} gotas`;
  }
  return `${dosagem} ${unidade || ''}`;
};

const formatarHorario = (hora: string) => {
  try {
    if (!hora || !hora.includes(':')) {
      return 'Horário inválido';
    }
    return hora;
  } catch {
    console.error('Erro ao formatar horário');
    return 'Horário inválido';
  }
};

const calcularDataFinalTratamento = (medicamento: Medicamento): Date => {
  try {
    const [dia, mes, ano] = medicamento.dataInicio.split('/').map(Number);
    const dataInicio = new Date(ano, mes - 1, dia);
    const dataFinal = new Date(dataInicio);
    dataFinal.setDate(dataFinal.getDate() + medicamento.duracaoTratamento);
    return dataFinal;
  } catch (error) {
    console.error('Erro ao calcular data final:', error);
    return new Date();
  }
};

const isTratamentoFinalizado = (medicamento: Medicamento): boolean => {
  const agora = new Date();
  const dataFinal = calcularDataFinalTratamento(medicamento);
  return agora > dataFinal || medicamento.ativo === false;
};

const filtrarPorPeriodo = (medicamentos: Medicamento[], periodo: FiltroPeriodo): Medicamento[] => {
  if (periodo === 'todos') return medicamentos;
  
  const agora = new Date();
  const dataLimite = new Date();
  
  if (periodo === 'mes') {
    dataLimite.setMonth(agora.getMonth() - 1);
  } else if (periodo === 'trimestre') {
    dataLimite.setMonth(agora.getMonth() - 3);
  }
  
  return medicamentos.filter(med => {
    const dataFinal = calcularDataFinalTratamento(med);
    return dataFinal >= dataLimite;
  });
};

const calcularTempoDesdeFinalizacao = (medicamento: Medicamento): string => {
  const agora = new Date();
  const dataFinal = calcularDataFinalTratamento(medicamento);
  
  const diffDias = Math.floor((agora.getTime() - dataFinal.getTime()) / (1000 * 60 * 60 * 24));
  
  if (diffDias === 0) return 'Hoje';
  if (diffDias === 1) return 'Ontem';
  if (diffDias < 7) return `Há ${diffDias} dias`;
  if (diffDias < 30) return `Há ${Math.floor(diffDias / 7)} semana${Math.floor(diffDias / 7) > 1 ? 's' : ''}`;
  if (diffDias < 365) return `Há ${Math.floor(diffDias / 30)} mês${Math.floor(diffDias / 30) > 1 ? 'es' : ''}`;
  return `Há ${Math.floor(diffDias / 365)} ano${Math.floor(diffDias / 365) > 1 ? 's' : ''}`;
};

// --- COMPONENTE PRINCIPAL ---

const HistoricoScreen = () => {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const [medicamentos, setMedicamentos] = useState<Medicamento[]>([]);
  const [loading, setLoading] = useState(true);
  const [filtroPeriodo, setFiltroPeriodo] = useState<FiltroPeriodo>('todos');

  const carregarMedicamentos = async () => {
    setLoading(true);
    try {
      const listaMedicamentos = await fetchMedicamentos();
      setMedicamentos(listaMedicamentos);
    } catch {
      console.error('Erro ao carregar medicamentos');
      Alert.alert('Erro', 'Não foi possível carregar o histórico de medicamentos.');
      setMedicamentos([]);
    } finally {
      setLoading(false);
    }
  };

  const medicamentosFinalizados = medicamentos.filter(med => isTratamentoFinalizado(med));
  const medicamentosFiltrados = filtrarPorPeriodo(medicamentosFinalizados, filtroPeriodo);

  const contadores = {
    todos: medicamentosFinalizados.length,
    mes: filtrarPorPeriodo(medicamentosFinalizados, 'mes').length,
    trimestre: filtrarPorPeriodo(medicamentosFinalizados, 'trimestre').length,
  };

  // --- LÓGICA DE COMPARTILHAMENTO ---
  const handleCompartilhar = async (medicamento: Medicamento) => {
    try {
      const dataFinal = calcularDataFinalTratamento(medicamento);
      const dataFinalFormatada = `${dataFinal.getDate().toString().padStart(2, '0')}/${(dataFinal.getMonth() + 1).toString().padStart(2, '0')}/${dataFinal.getFullYear()}`;
      
      const mensagem = `📋 Relatório de Medicamento Finalizado\n\n`
        + `👤 Paciente: ${medicamento.nomePaciente}\n`
        + `💊 Medicamento: ${medicamento.nome}\n`
        + `🧪 Dosagem: ${formatarDosagem(medicamento.tipo, medicamento.dosagem, medicamento.unidade)}\n`
        + `⏰ Horário de Início: ${formatarHorario(medicamento.horario_inicial)}\n`
        + `🔄 Intervalo: ${medicamento.intervalo_horas} horas\n`
        + `📅 Data Início: ${medicamento.dataInicio}\n`
        + `🏁 Data Conclusão: ${dataFinalFormatada}\n`
        + `📊 Duração: ${medicamento.duracaoTratamento} dias\n`
        + `✅ Status: Tratamento Concluído\n`
        + `📝 Notas: ${medicamento.notas || 'Nenhuma'}`;
      
      await Share.share({ message: mensagem, title: 'Relatório de Medicamento' });
    } catch {
      Alert.alert('Erro', 'Não foi possível compartilhar o relatório.');
    }
  };

  // --- LÓGICA DE EXCLUSÃO PROFISSIONAL ---

  const executarExclusaoDoBanco = async (id: number) => {
    try {
      await deleteMedicamento(id);
      setMedicamentos(prev => prev.filter(med => med.id !== id));
      Alert.alert('✅ Sucesso', 'Item removido do histórico.');
    } catch (error) {
      console.error('Erro ao excluir:', error);
      Alert.alert('❌ Erro', 'Não foi possível excluir o medicamento do banco de dados.');
    }
  };

  const handleExcluir = async (id: number, medicamento: Medicamento) => {
    let alarmesAtivos = 0;
    let houveErroNaVerificacao = false;

    // 1. Verificar alarmes (com tratamento de erro para não travar)
    try {
      alarmesAtivos = await contarAlarmesAtivos(id);
    } catch (error) {
      console.warn('Falha ao verificar alarmes (ignorado para permitir exclusão):', error);
      houveErroNaVerificacao = true;
    }
      
    // CENÁRIO 1: Sem alarmes (Fluxo Padrão com Opção de Backup)
    if (alarmesAtivos === 0) {
      Alert.alert(
        'Limpar Histórico',
        `O que deseja fazer com o registro de "${medicamento.nome}"?\n\nRecomendamos salvar uma cópia antes de apagar para não perder informações médicas importantes.` + 
        (houveErroNaVerificacao ? '\n\n(Nota: Erro ao verificar alarmes, mas a exclusão forçada está disponível)' : ''),
        [
          { text: 'Cancelar', style: 'cancel' },
          {
            text: '📤 Salvar e Excluir', // Opção Segura
            onPress: async () => {
              // A. Gera o compartilhamento
              await handleCompartilhar(medicamento);
              
              // B. Pergunta final para confirmar se deu certo
              setTimeout(() => {
                Alert.alert(
                  'Confirmação Final',
                  'O arquivo foi salvo/enviado com sucesso? Podemos apagar o registro do aplicativo agora?',
                  [
                    { text: 'Não, manter', style: 'cancel' },
                    { 
                      text: 'Sim, Apagar', 
                      style: 'destructive',
                      onPress: () => executarExclusaoDoBanco(id) 
                    }
                  ]
                );
              }, 600); // Pequeno delay para UX suave
            },
          },
          {
            text: '🗑️ Apenas Excluir', // Opção Rápida
            style: 'destructive',
            onPress: () => executarExclusaoDoBanco(id),
          },
        ]
      );
      return;
    } 
    
    // CENÁRIO 2: Com alarmes ativos (Fluxo de Atenção)
    else {
      let horariosTexto = '';
      try {
        const proximosHorarios = await listarProximosAlarmes(id);
        horariosTexto = proximosHorarios.length > 0 
          ? `\n\n📅 Próximos alarmes:\n${proximosHorarios.map(h => `• ${h}`).join('\n')}`
          : '';
      } catch {
        // Ignora erro
      }
      
      Alert.alert(
        '⚠️ Alarmes Ativos Detectados',
        `Este medicamento ainda possui ${alarmesAtivos} alarme(s) ativo(s).${horariosTexto}\n\n` +
        `Se você excluir agora, todos os alarmes serão cancelados e o histórico será perdido.`,
        [
          { text: 'Voltar', style: 'cancel' },
          {
            text: 'Excluir Tudo',
            style: 'destructive',
            onPress: () => executarExclusaoDoBanco(id),
          },
        ]
      );
    }
  };
  
  // --- LISTENERS E EFEITOS ---

  useEffect(() => {
    if (isFocused) {
      carregarMedicamentos();
    }
    
    const listenerAdd = DeviceEventEmitter.addListener('medicamento-adicionado', carregarMedicamentos);
    const listenerDelete = DeviceEventEmitter.addListener('medicamento-excluido', carregarMedicamentos); 
    const listenerDoseTomada = DeviceEventEmitter.addListener('dose-tomada', carregarMedicamentos); 

    return () => {
      listenerAdd.remove();
      listenerDelete.remove();
      listenerDoseTomada.remove();
    };
  }, [isFocused]);

  // --- RENDERIZAÇÃO ---

  const renderFiltros = () => (
    <View style={styles.filterContainer}>
      <TouchableOpacity
        style={[
          styles.filterButton,
          filtroPeriodo === 'todos' && styles.filterButtonActive
        ]}
        onPress={() => setFiltroPeriodo('todos')}
      >
        <Text style={[
          styles.filterButtonText,
          filtroPeriodo === 'todos' && styles.filterButtonTextActive
        ]}>
          📚 Todos
        </Text>
        <View style={[
          styles.filterBadge,
          filtroPeriodo === 'todos' && styles.filterBadgeActive
        ]}>
          <Text style={[
            styles.filterBadgeText,
            filtroPeriodo === 'todos' && styles.filterBadgeTextActive
          ]}>
            {contadores.todos}
          </Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.filterButton,
          filtroPeriodo === 'mes' && styles.filterButtonActive
        ]}
        onPress={() => setFiltroPeriodo('mes')}
      >
        <Text style={[
          styles.filterButtonText,
          filtroPeriodo === 'mes' && styles.filterButtonTextActive
        ]}>
          📅 Último Mês
        </Text>
        <View style={[
          styles.filterBadge,
          filtroPeriodo === 'mes' && styles.filterBadgeActive
        ]}>
          <Text style={[
            styles.filterBadgeText,
            filtroPeriodo === 'mes' && styles.filterBadgeTextActive
          ]}>
            {contadores.mes}
          </Text>
        </View>
      </TouchableOpacity>

      <TouchableOpacity
        style={[
          styles.filterButton,
          filtroPeriodo === 'trimestre' && styles.filterButtonActive
        ]}
        onPress={() => setFiltroPeriodo('trimestre')}
      >
        <Text style={[
          styles.filterButtonText,
          filtroPeriodo === 'trimestre' && styles.filterButtonTextActive
        ]}>
          📆 3 Meses
        </Text>
        <View style={[
          styles.filterBadge,
          filtroPeriodo === 'trimestre' && styles.filterBadgeActive
        ]}>
          <Text style={[
            styles.filterBadgeText,
            filtroPeriodo === 'trimestre' && styles.filterBadgeTextActive
          ]}>
            {contadores.trimestre}
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );

  const renderItem = ({ item }: { item: Medicamento }) => {
    const tempoFinalizado = calcularTempoDesdeFinalizacao(item);
    const dataFinal = calcularDataFinalTratamento(item);
    const dataFinalFormatada = `${dataFinal.getDate().toString().padStart(2, '0')}/${(dataFinal.getMonth() + 1).toString().padStart(2, '0')}/${dataFinal.getFullYear()}`;
    
    return (
      <View style={styles.card}>
        <View style={styles.cardStatusBar} />

        <View style={styles.cardHeader}>
          <View style={styles.headerContent}>
            <Text style={styles.medName}>{item.nome}</Text>
            <Text style={styles.patientName}>{item.nomePaciente}</Text>
            
            <View style={styles.statusBadge}>
              <Text style={styles.statusText}>
                ✅ Concluído • {tempoFinalizado}
              </Text>
            </View>

            <View style={styles.progressContainer}>
              <View style={styles.progressBarBackground}>
                <View style={styles.progressBarFill} />
              </View>
              <Text style={styles.progressText}>100% concluído</Text>
            </View>
          </View>
          
          <View style={styles.actionButtons}>
            <TouchableOpacity onPress={() => handleCompartilhar(item)} style={styles.shareButton}>
              <Text style={styles.shareIcon}>📤</Text>
            </TouchableOpacity>
            {item.id && ( 
              <TouchableOpacity 
                onPress={() => handleExcluir(item.id!, item)} 
                style={styles.deleteButton}
              >
                <Text style={styles.deleteIcon}>🗑️</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        <View style={styles.cardBody}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>💊 Dosagem:</Text>
            <Text style={styles.detailValue}>{formatarDosagem(item.tipo, item.dosagem, item.unidade)}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>📅 Início:</Text>
            <Text style={styles.detailValue}>{item.dataInicio} às {item.horario_inicial}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>🏁 Conclusão:</Text>
            <Text style={styles.detailValue}>{dataFinalFormatada}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>⏱️ Intervalo:</Text>
            <Text style={styles.detailValue}>A cada {item.intervalo_horas}h</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>📊 Duração:</Text>
            <Text style={styles.detailValue}>{item.duracaoTratamento} dia(s)</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>💉 Total de doses:</Text>
            <Text style={styles.detailValue}>{item.dosesTotais}</Text>
          </View>
          {item.notas && (
            <View style={styles.notesContainer}>
              <Text style={styles.notesLabel}>📝 Observações:</Text>
              <Text style={styles.notesText}>{item.notas}</Text>
            </View>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar backgroundColor="#054F77" barStyle="light-content" />
      
      <LinearGradient colors={['#054F77', '#0A7AB8']} style={styles.gradientContainer}>
        <SafeAreaView style={styles.safeAreaContent} edges={['left', 'right', 'bottom']}>
          {loading ? (
            <View style={styles.centered}>
              <ActivityIndicator size="large" color="white" /> 
              <Text style={styles.loadingText}>Carregando histórico...</Text>
            </View>
          ) : medicamentosFinalizados.length === 0 ? (
            <View style={styles.centered}>
              <Text style={styles.emptyIcon}>📋</Text>
              <Text style={styles.emptyText}>Nenhum tratamento finalizado</Text>
              <Text style={styles.emptySubtitle}>Os medicamentos concluídos aparecerão aqui</Text>
              <TouchableOpacity 
                style={styles.addButton} 
                onPress={() => navigation.navigate('CadastroMedicamento' as never)}
              >
                <Text style={styles.addButtonText}>Adicionar Medicamento</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <>
              {renderFiltros()}
              
              {medicamentosFiltrados.length === 0 ? (
                <View style={styles.centered}>
                  <Text style={styles.emptyIcon}>🔍</Text>
                  <Text style={styles.emptyText}>
                    Nenhum tratamento finalizado {filtroPeriodo === 'mes' ? 'no último mês' : filtroPeriodo === 'trimestre' ? 'nos últimos 3 meses' : ''}
                  </Text>
                  <Text style={styles.emptySubtitle}>
                    Tente outro período ou volte para "Todos"
                  </Text>
                </View>
              ) : (
                <FlatList
                  data={medicamentosFiltrados}
                  renderItem={renderItem}
                  keyExtractor={(item) => String(item.id)}
                  contentContainerStyle={styles.listContainer}
                  showsVerticalScrollIndicator={false}
                  ListHeaderComponent={
                    <Text style={styles.screenSubtitle}>
                      📚 {contadores.todos} tratamento{contadores.todos !== 1 ? 's' : ''} concluído{contadores.todos !== 1 ? 's' : ''}
                    </Text>
                  }
                />
              )}
            </>
          )}
        </SafeAreaView>
      </LinearGradient>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  gradientContainer: {
    flex: 1,
  },
  safeAreaContent: {
    flex: 1,
  },
  filterContainer: {
    flexDirection: 'row',
    paddingHorizontal: 15,
    paddingVertical: 15,
    gap: 8,
  },
  filterButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: 'transparent',
    gap: 6,
  },
  filterButtonActive: {
    backgroundColor: 'white',
    borderColor: 'white',
  },
  filterButtonText: {
    color: 'white',
    fontSize: 11,
    fontWeight: '600',
  },
  filterButtonTextActive: {
    color: '#054F77',
  },
  filterBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    minWidth: 24,
    alignItems: 'center',
  },
  filterBadgeActive: {
    backgroundColor: '#054F77',
  },
  filterBadgeText: {
    color: 'white',
    fontSize: 11,
    fontWeight: 'bold',
  },
  filterBadgeTextActive: {
    color: 'white',
  },
  screenSubtitle: {
    fontSize: 16,
    color: 'white', 
    textAlign: 'center',
    fontWeight: '600',
    marginBottom: 15,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  loadingText: {
    marginTop: 15,
    fontSize: 16,
    color: 'white',
  },
  emptyIcon: {
    fontSize: 60,
    marginBottom: 20,
  },
  emptyText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: 'white', 
    textAlign: 'center',
    marginBottom: 10,
  },
  emptySubtitle: {
    fontSize: 16,
    color: 'rgba(255,255,255,0.7)', 
    textAlign: 'center',
    marginBottom: 30,
  },
  addButton: {
    backgroundColor: 'white',
    paddingHorizontal: 30,
    paddingVertical: 15,
    borderRadius: 25,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  addButtonText: {
    color: '#054F77',
    fontSize: 16,
    fontWeight: 'bold',
  },
  listContainer: {
    paddingHorizontal: 15,
    paddingTop: 10, 
    paddingBottom: 50,
  },
  card: {
    backgroundColor: '#FFF',
    borderRadius: 15,
    marginBottom: 15,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    borderLeftWidth: 4,
    borderLeftColor: '#4CAF50',
  },
  cardStatusBar: {
    height: 4,
    width: '100%',
    backgroundColor: '#4CAF50',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    padding: 15,
    backgroundColor: 'rgba(76, 175, 80, 0.05)',
  },
  headerContent: {
    flex: 1,
  },
  medName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#054f77',
    marginBottom: 4,
  },
  patientName: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    alignSelf: 'flex-start',
    marginBottom: 8,
    backgroundColor: '#4CAF50',
  },
  statusText: {
    color: 'white',
    fontSize: 11,
    fontWeight: 'bold',
  },
  progressContainer: {
    marginTop: 8,
  },
  progressBarBackground: {
    height: 6,
    backgroundColor: 'rgba(76, 175, 80, 0.2)',
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    width: '100%',
    backgroundColor: '#4CAF50',
    borderRadius: 3,
  },
  progressText: {
    fontSize: 10,
    color: '#666',
    marginTop: 4,
    fontWeight: '600',
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  shareButton: {
    padding: 8,
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderRadius: 20,
  },
  shareIcon: {
    fontSize: 18,
  },
  deleteButton: {
    padding: 8,
    backgroundColor: 'rgba(244, 67, 54, 0.1)',
    borderRadius: 20,
  },
  deleteIcon: {
    fontSize: 18,
  },
  cardBody: {
    padding: 15,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    paddingVertical: 2,
  },
  detailLabel: {
    fontSize: 14,
    color: '#777',
    fontWeight: '500',
  },
  detailValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    textAlign: 'right',
    flex: 1,
    marginLeft: 10,
  },
  notesContainer: {
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
  },
  notesLabel: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#555',
    marginBottom: 5,
  },
  notesText: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
    fontStyle: 'italic',
  },
});

export default HistoricoScreen;