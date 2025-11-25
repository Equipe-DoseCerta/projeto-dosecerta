import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
  Switch,
  Alert,
  StatusBar,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  fetchMedicamentos,
  Medicamento,
  registrarDoseTomada,
  desregistrarDoseTomada,
  fetchDosesTomadas,
  DoseTomada, 
} from '../database/database';

import {
  listenMedicamentoExcluido,
  listenMedicamentoAdicionado
} from '../services/eventService';

import { getUnidadePorTipo } from '../services/notificationUtils';

import { 
  silenciarMedicamento,
  reativarMedicamento,
} from '../services/alarmeService';

import NativeAlarmService from '../services/NativeAlarmService';

const DOSES_SILENCIADAS_KEY = 'doses_silenciadas';

interface DoseAtiva {
  id: string;
  medicamentoId: number;
  medicamento: string;
  paciente: string;
  horario: string;
  data: Date;
  dosagem: string;
  tipo: string;
  ativo: boolean;
  tomada: boolean;
}

// ============================================================================
// FUNÇÕES AUXILIARES PARA SILENCIAMENTO DE DOSES INDIVIDUAIS
// ============================================================================

const silenciarDose = async (doseId: string): Promise<void> => {
  try {
    console.log(`[DOSE_SILENCE] 🔇 Silenciando dose individual: ${doseId}`);
    
    const data = await AsyncStorage.getItem(DOSES_SILENCIADAS_KEY);
    let dosesSilenciadas: string[] = data ? JSON.parse(data) : [];
    
    if (!dosesSilenciadas.includes(doseId)) {
      dosesSilenciadas.push(doseId);
      await AsyncStorage.setItem(DOSES_SILENCIADAS_KEY, JSON.stringify(dosesSilenciadas));
      console.log(`[DOSE_SILENCE] ✅ Dose ${doseId} silenciada com sucesso`);
    }
  } catch (error) {
    console.error('[DOSE_SILENCE] ❌ Erro ao silenciar dose:', error);
    throw error;
  }
};

const reativarDose = async (doseId: string): Promise<void> => {
  try {
    console.log(`[DOSE_SILENCE] 🔔 Reativando dose individual: ${doseId}`);
    
    const data = await AsyncStorage.getItem(DOSES_SILENCIADAS_KEY);
    let dosesSilenciadas: string[] = data ? JSON.parse(data) : [];
    
    dosesSilenciadas = dosesSilenciadas.filter(id => id !== doseId);
    await AsyncStorage.setItem(DOSES_SILENCIADAS_KEY, JSON.stringify(dosesSilenciadas));
    
    console.log(`[DOSE_SILENCE] ✅ Dose ${doseId} reativada com sucesso`);
  } catch (error) {
    console.error('[DOSE_SILENCE] ❌ Erro ao reativar dose:', error);
    throw error;
  }
};

const isDoseSilenciada = async (doseId: string): Promise<boolean> => {
  try {
    const data = await AsyncStorage.getItem(DOSES_SILENCIADAS_KEY);
    const dosesSilenciadas: string[] = data ? JSON.parse(data) : [];
    return dosesSilenciadas.includes(doseId);
  } catch (error) {
    console.error('[DOSE_SILENCE] ❌ Erro ao verificar silenciamento:', error);
    return false;
  }
};

// ============================================================================
// COMPONENTE PRINCIPAL
// ============================================================================

const MedicamentosAtivosScreen = () => {
  const [doses, setDoses] = useState<DoseAtiva[]>([]);
  const [pacienteModalVisible, setPacienteModalVisible] = useState(false);
  const [selectedPaciente, setSelectedPaciente] = useState<string | null>(null);
  const [silenciadosIds, setSilenciadosIds] = useState<number[]>([]);
  const [dosesSilenciadasIds, setDosesSilenciadasIds] = useState<string[]>([]);

  const showAlert = (title: string, message: string) => {
    Alert.alert(title, message);
  };

  const loadSilencedState = useCallback(async () => {
    try {
      const data = await AsyncStorage.getItem('medicamentos_silenciados');
      const ids: number[] = data ? JSON.parse(data) : [];
      setSilenciadosIds(ids);
    } catch (error) {
      console.error('Erro ao carregar estado de silenciamento:', error);
    }
  }, []);

  const loadSilencedDoses = useCallback(async () => {
    try {
      const data = await AsyncStorage.getItem(DOSES_SILENCIADAS_KEY);
      const ids: string[] = data ? JSON.parse(data) : [];
      setDosesSilenciadasIds(ids);
      console.log(`[DOSE_SILENCE] 📋 Doses silenciadas carregadas: ${ids.length}`);
    } catch (error) {
      console.error('[DOSE_SILENCE] ❌ Erro ao carregar doses silenciadas:', error);
    }
  }, []);

  useEffect(() => {
    loadSilencedState();
    loadSilencedDoses();
  }, [loadSilencedState, loadSilencedDoses]);

  /**
   * 🔥 FUNÇÃO CORRIGIDA: Mostra apenas doses futuras ou pendentes (atrasadas não tomadas)
   */
  const carregarDoses = useCallback(async () => {
    try {
      console.log('[DOSES] 🔥 Iniciando carregamento de doses...');
      
      const medicamentos = await fetchMedicamentos();
      const agora = new Date();

      const silencedData = await AsyncStorage.getItem('medicamentos_silenciados');
      const silencedIds: number[] = silencedData ? JSON.parse(silencedData) : [];
      setSilenciadosIds(silencedIds);

      const novasDoses = medicamentos.flatMap((med: Medicamento) => {
        if (!med.id || !med.horario_inicial || !med.intervalo_horas || !med.dataInicio || med.ativo === false) {
          return [];
        }

        const [dia, mes, ano] = med.dataInicio.split('/').map(Number);
        const [hora, minuto] = med.horario_inicial.split(':').map(Number);
        
        if (isNaN(dia) || isNaN(mes) || isNaN(ano) || isNaN(hora) || isNaN(minuto)) {
          console.warn(`Dados inválidos para medicamento ${med.nome}`);
          return [];
        }

        const inicioTratamento = new Date(ano, mes - 1, dia, hora, minuto);
        const totalHorasTratamento = med.duracaoTratamento * 24;
        const fimTratamento = new Date(inicioTratamento.getTime() + totalHorasTratamento * 60 * 60 * 1000);

        if (fimTratamento < agora) return [];

        if (med.intervalo_horas <= 0) {
          console.warn(`Intervalo inválido para medicamento ${med.nome}`);
          return [];
        }

        const totalDoses = Math.ceil(totalHorasTratamento / med.intervalo_horas);
        const todasDoses: DoseAtiva[] = [];
        const isSilenced = silencedIds.includes(med.id);

        for (let i = 0; i < totalDoses; i++) {
          const doseTime = new Date(inicioTratamento.getTime() + i * med.intervalo_horas * 60 * 60 * 1000);
          
          const horario = `${doseTime.getHours().toString().padStart(2, '0')}:${doseTime.getMinutes().toString().padStart(2, '0')}`;
          const doseId = `${med.id}-${doseTime.getTime()}`;
          
          todasDoses.push({
            id: doseId,
            medicamentoId: med.id!,
            medicamento: med.nome,
            paciente: med.nomePaciente,
            horario,
            data: doseTime,
            dosagem: med.dosagem,
            tipo: med.tipo,
            ativo: !isSilenced, 
            tomada: false,
          });
        }

        return todasDoses;
      });
      
      console.log(`[DOSES] 📋 Total de doses calculadas: ${novasDoses.length}`);

      // Verificar quais doses já foram tomadas
      const dosesComStatus = await Promise.all(
        novasDoses.map(async (dose) => {
          try {
            const dosesTomadasDB = await fetchDosesTomadas(dose.medicamentoId);
            
            const foiTomada = dosesTomadasDB.some(
              (dt: DoseTomada) => dt.dose_id === dose.id 
            );
            
            if (foiTomada) {
              console.log(`[DOSES] ✅ Dose ${dose.id} marcada como TOMADA`);
            }
            
            return { ...dose, tomada: foiTomada };
          } catch (error) {
            console.warn('Erro ao verificar dose tomada:', error);
            return dose;
          }
        })
      );

      // Verificar silenciamento INDIVIDUAL de cada dose
      const dosesComSilenciamento = await Promise.all(
        dosesComStatus.map(async (dose) => {
          const doseSilenciada = await isDoseSilenciada(dose.id);
          const medicamentoSilenciado = silencedIds.includes(dose.medicamentoId);
          return { 
            ...dose, 
            ativo: !medicamentoSilenciado && !doseSilenciada 
          };
        })
      );

      // 🔥 FILTRO CORRIGIDO: Apenas doses FUTURAS (ignora passadas, mesmo não tomadas)
      const dosesRelevantes = dosesComSilenciamento.filter(d => 
        d.data.getTime() >= agora.getTime()
      );
      
      console.log(`[DOSES] 📊 Doses relevantes (FUTURAS): ${dosesRelevantes.length}`);
      console.log(`[DOSES] ✅ Doses tomadas: ${dosesRelevantes.filter(d => d.tomada).length}`);
      
      setDoses(dosesRelevantes.sort((a, b) => a.data.getTime() - b.data.getTime()));

    } catch (error) {
       console.error("[DOSES] ❌ Erro ao carregar doses:", error);
       showAlert('Erro', 'Não foi possível carregar as doses'); 
    }
  }, []);

  useEffect(() => {
    carregarDoses();
  }, [carregarDoses]);

  useEffect(() => {
    const excluidoSubscription = listenMedicamentoExcluido((idExcluido: number) => {
      setDoses(prev => prev.filter(d => {
        const medId = parseInt(d.id.split("-")[0], 10);
        return medId !== idExcluido;
      }));
    });

    return () => {
      if (typeof excluidoSubscription.remove === 'function') {
        excluidoSubscription.remove();
      }
    };
  }, []);

  useEffect(() => {
    const adicionadoSubscription = listenMedicamentoAdicionado(() => {
      carregarDoses();
    });

    return () => {
       if (typeof adicionadoSubscription.remove === 'function') {
        adicionadoSubscription.remove();
      }
    };
  }, [carregarDoses]);

  /**
   * FUNÇÃO UNIFICADA: Alterna o status de Tomada/Não Tomada
   */
  const toggleDoseTomada = useCallback(async (doseId: string, isCurrentlyTaken: boolean) => {
    let dose: DoseAtiva | undefined;
    setDoses(prevDoses => {
      dose = prevDoses.find(d => d.id === doseId);
      return prevDoses;
    });

    if (!dose) {
      showAlert('Erro', 'Dose não encontrada');
      return;
    }
    
    try {
      if (isCurrentlyTaken) {
        console.log(`[DOSE_TOGGLE] ↩️ Desregistrando dose: ${doseId}`);
        await desregistrarDoseTomada(dose.medicamentoId, dose.id); 
        
        setDoses(prevDoses =>
          prevDoses.map(d =>
            d.id === doseId ? { ...d, tomada: false } : d
          )
        );
        
        console.log(`[DOSE_TOGGLE] ✅ Dose ${doseId} desregistrada com sucesso!`);
        
      } else {
        console.log(`[DOSE_TOGGLE] 💊 Registrando dose: ${doseId}`);
        
        const dataStr = dose.data.toISOString().split('T')[0];
        
        await registrarDoseTomada(
          dose.medicamentoId,
          dose.id,
          dose.horario,
          dataStr
        );
        
        setDoses(prevDoses =>
          prevDoses.map(d =>
            d.id === doseId ? { ...d, tomada: true } : d
          )
        );
        
        console.log(`[DOSE_TOGGLE] ✅ Dose ${doseId} registrada com sucesso!`);
      }
    } catch (error) {
      console.error('[DOSE_TOGGLE] ❌ Erro ao alternar status da dose:', error);
      showAlert('Erro', 'Não foi possível alterar o status da dose');
    }
  }, [setDoses]);
  
  /**
   * Toggle para silenciar/reativar MEDICAMENTO INTEIRO
   */
  const toggleMedicamento = useCallback(async (medicamentoId: number) => {
    try {
      console.log(`[TOGGLE] 🔄 Toggle chamado para medicamento ID BASE: ${medicamentoId}`);
      
      const medicamentoIdBase = medicamentoId;
      const isCurrentlySilenced = silenciadosIds.includes(medicamentoIdBase);
      console.log(`[TOGGLE] 🔍 Estado atual: ${isCurrentlySilenced ? 'SILENCIADO' : 'ATIVO'}`);
      
      const medicamentos = await fetchMedicamentos();
      const medicamento = medicamentos.find((m: any) => m.id === medicamentoIdBase);
      
      if (!medicamento) {
        console.error(`[TOGGLE] ❌ Medicamento ${medicamentoIdBase} não encontrado`);
        showAlert('Erro', 'Medicamento não encontrado');
        return;
      }
      
      console.log(`[TOGGLE] ✅ Medicamento encontrado: ${medicamento.nome}`);

      if (isCurrentlySilenced) {
        console.log(`[TOGGLE] 🔔 Reativando medicamento ${medicamentoIdBase}...`);
        
        try {
          await reativarMedicamento(medicamentoIdBase);
          console.log(`[TOGGLE] ✅ Passo 1: Removido da lista de silenciados`);
          
          await NativeAlarmService.agendarTodosAlarmes(medicamento);
          console.log(`[TOGGLE] ✅ Passo 2: Alarmes reagendados`);
          
          setSilenciadosIds(prev => {
            const newIds = prev.filter(id => id !== medicamentoIdBase);
            console.log(`[TOGGLE] 📋 IDs silenciados atualizados:`, newIds);
            return newIds;
          });
          
          setDoses(prevDoses =>
            prevDoses.map(dose =>
              dose.medicamentoId === medicamentoIdBase 
              ? { ...dose, ativo: true } 
              : dose
            )
          );
          
          console.log(`[TOGGLE] 🎉 Medicamento ${medicamento.nome} REATIVADO!`);
          showAlert('Sucesso', `🔔 Alarmes de "${medicamento.nome}" reativados!`);
          
        } catch (error) {
          console.error('[TOGGLE] ❌ Erro ao reativar:', error);
          showAlert('Erro', 'Não foi possível reativar os alarmes');
        }
        
      } else {
        console.log(`[TOGGLE] 🔇 Silenciando medicamento ${medicamentoIdBase}...`);
        
        try {
          await silenciarMedicamento(medicamentoIdBase);
          console.log(`[TOGGLE] ✅ Passo 1: Adicionado à lista de silenciados e alarmes cancelados`);
          
          setSilenciadosIds(prev => {
            const newIds = [...prev, medicamentoIdBase];
            console.log(`[TOGGLE] 📋 IDs silenciados atualizados:`, newIds);
            return newIds;
          });
          
          setDoses(prevDoses =>
            prevDoses.map(dose =>
              dose.medicamentoId === medicamentoIdBase 
              ? { ...dose, ativo: false } 
              : dose
            )
          );
          
          console.log(`[TOGGLE] 🎉 Medicamento ${medicamento.nome} SILENCIADO!`);
          showAlert('Sucesso', `🔇 Alarmes de "${medicamento.nome}" silenciados!`);
          
        } catch (error) {
          console.error('[TOGGLE] ❌ Erro ao silenciar:', error);
          showAlert('Erro', 'Não foi possível silenciar os alarmes');
        }
      }
    } catch (error) {
      console.error('[TOGGLE] ❌ Erro crítico ao alternar silenciamento:', error);
      showAlert('Erro', 'Erro ao processar solicitação');
    }
  }, [silenciadosIds]);

  /**
   * Toggle para silenciar/reativar DOSE INDIVIDUAL
   */
  const toggleDoseIndividual = useCallback(async (doseId: string) => {
    try {
      console.log(`[TOGGLE_DOSE] 🔄 Toggle chamado para dose: ${doseId}`);
      
      const isSilenced = dosesSilenciadasIds.includes(doseId);
      console.log(`[TOGGLE_DOSE] 🔍 Estado atual: ${isSilenced ? 'SILENCIADA' : 'ATIVA'}`);

      if (isSilenced) {
        await reativarDose(doseId);
        setDosesSilenciadasIds(prev => prev.filter(id => id !== doseId));
        
        setDoses(prevDoses =>
          prevDoses.map(dose => {
            if (dose.id === doseId) {
              const medicamentoSilenciado = silenciadosIds.includes(dose.medicamentoId);
              return { ...dose, ativo: !medicamentoSilenciado };
            }
            return dose;
          })
        );
        
        console.log(`[TOGGLE_DOSE] 🎉 Dose ${doseId} REATIVADA!`);
        showAlert('Sucesso', '🔔 Alarme desta dose reativado!');
      } else {
        await silenciarDose(doseId);
        setDosesSilenciadasIds(prev => [...prev, doseId]);
        
        setDoses(prevDoses =>
          prevDoses.map(dose =>
            dose.id === doseId ? { ...dose, ativo: false } : dose
          )
        );
        
        console.log(`[TOGGLE_DOSE] 🎉 Dose ${doseId} SILENCIADA!`);
        showAlert('Sucesso', '🔇 Alarme desta dose silenciado!');
      }
    } catch (error) {
      console.error('[TOGGLE_DOSE] ❌ Erro ao alternar dose:', error);
      showAlert('Erro', 'Não foi possível alterar o alarme desta dose');
    }
  }, [dosesSilenciadasIds, silenciadosIds]);

  const dosesPorPaciente = doses.reduce((acc, dose) => {
    const paciente = dose.paciente || 'Sem Paciente';
    if (!acc[paciente]) {
      acc[paciente] = [];
    }
    acc[paciente].push(dose);
    return acc;
  }, {} as Record<string, DoseAtiva[]>);

  /**
   * 🔥 FUNÇÃO CORRIGIDA: Encontra apenas a PRÓXIMA dose FUTURA (não tomada)
   */
  const encontrarProximaDose = (dosesMed: DoseAtiva[]): DoseAtiva | undefined => {
    const agora = new Date();
    
    // Filtra apenas doses FUTURAS e não tomadas
    return dosesMed
      .filter(d => !d.tomada && d.data.getTime() >= agora.getTime())
      .sort((a, b) => a.data.getTime() - b.data.getTime())[0];
  };

  const formatarDataRelativa = (data: Date): string => {
    const hoje = new Date();
    const amanha = new Date(hoje);
    amanha.setDate(amanha.getDate() + 1);

    const dataDose = new Date(data.getFullYear(), data.getMonth(), data.getDate());
    const dataHoje = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
    const dataAmanha = new Date(amanha.getFullYear(), amanha.getMonth(), amanha.getDate());

    if (dataDose.getTime() === dataHoje.getTime()) {
      return 'Hoje';
    }
    if (dataDose.getTime() === dataAmanha.getTime()) {
      return 'Amanhã';
    }
    return `${data.getDate().toString().padStart(2, '0')}/${(data.getMonth() + 1).toString().padStart(2, '0')}`;
  };

  const abrirModalPaciente = (paciente: string) => {
    setSelectedPaciente(paciente);
    setPacienteModalVisible(true);
  };

  const getDosesParaModal = (): DoseAtiva[] => {
    if (!selectedPaciente) return [];
    const dosesPac = doses.filter(d => (d.paciente || 'Sem Paciente') === selectedPaciente);
    return dosesPac.sort((a, b) => a.data.getTime() - b.data.getTime());
  };

  const agora = new Date();
  const totalDoses = doses.length;

  return (
    <SafeAreaView style={styles.containerMain} edges={['bottom', 'left', 'right']}>
      <View style={styles.container}>
        <StatusBar barStyle="light-content" backgroundColor="#054F77" />
        
        <View style={styles.header}>
          <Text style={styles.subtitle}>Suas próximas doses programadas</Text>
        </View>

        <ScrollView contentContainerStyle={styles.scrollContainer}>
          {totalDoses === 0 ? (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>🔭</Text>
              <Text style={styles.emptyMessage}>
                Nenhum plano de medicação ativo.
              </Text>
            </View>
          ) : (
            Object.entries(dosesPorPaciente).map(([paciente, dosesPac]) => {
              const medicamentosUnicos = [...new Set(dosesPac.filter(d => !d.tomada || d.data.getTime() >= agora.getTime()).map(d => d.medicamento))];
              const dosesRestantes = dosesPac.filter(d => !d.tomada);
  
              return (
                <TouchableOpacity 
                  key={paciente} 
                  onPress={() => abrirModalPaciente(paciente)}
                  style={styles.pacienteCard}
                  accessibilityLabel={`Ver doses de ${paciente}`}
                >
                  <View style={styles.cardHeader}>
                    <Text style={styles.pacienteIcon}>👤</Text>
                    <Text style={styles.pacienteNome}>{paciente}</Text>
                    
                    <View style={styles.indicatorContainer}>
                      <Text style={styles.indicatorText}>Ver detalhes</Text>
                      <Text style={styles.indicatorArrow}>➡️</Text>
                    </View>
                  </View>
  
                  <Text style={styles.medicamentoCount}>
                    {medicamentosUnicos.length} medicamento{medicamentosUnicos.length > 1 ? "s" : ""} • {dosesRestantes.length} dose{dosesRestantes.length > 1 ? "s" : ""} restante{dosesRestantes.length > 1 ? "s" : ""}
                  </Text>
  
                  <View>
                    {[...new Set(dosesPac.map(d => d.medicamento))].map(medicamento => {
                      const dosesMed = dosesPac.filter(d => d.medicamento === medicamento);
                      const proximaDose = encontrarProximaDose(dosesMed);
                      
                      const isSilenced = silenciadosIds.includes(dosesMed[0].medicamentoId);
                      const isAtivo = !isSilenced;
  
                      return (
                        <View key={medicamento} style={[styles.medicamentoItem, !isAtivo && styles.medicamentoItemInativo]}>
                          <View style={styles.medicamentoHeader}>
                            <View style={styles.medicamentoInfo}>
                              <Text style={styles.medicamentoIcon}>💊</Text>
                              <Text style={[styles.medicamentoNomeItem, !isAtivo && styles.medicamentoNomeInativo]}>{medicamento}</Text>
                            </View>
                            
                            <TouchableOpacity 
                              onPress={() => {
                                if (dosesMed.length > 0) {
                                  toggleMedicamento(dosesMed[0].medicamentoId);
                                }
                              }}
                              style={styles.silenceIndicator}
                              accessibilityLabel={isAtivo ? `Silenciar ${medicamento}` : `Reativar ${medicamento}`}
                            >
                              <Text style={styles.notificationIcon}>{isAtivo ? "🔔" : "🔕"}</Text>
                              <Text style={[styles.silenceText, !isAtivo && styles.silenceTextInativo]}>
                                {isAtivo ? "Ativo" : "Silenciado"}
                              </Text>
                            </TouchableOpacity>
                          </View>
  
                          <View style={styles.infoContainer}>
                            <View style={styles.infoItem}>
                              <Text style={styles.infoIcon}>💧</Text>
                              <Text style={[styles.infoText, !isAtivo && styles.infoTextInativo]}>
                                <Text style={styles.boldText}>{dosesMed[0].dosagem}</Text> {getUnidadePorTipo(dosesMed[0].tipo)}
                              </Text>
                            </View>
  
                            {proximaDose && (
                              <View style={styles.proximaDoseContainer}>
                                <View style={styles.infoItem}>
                                  <Text style={styles.infoIcon}>⏰</Text>
                                  <Text style={styles.proximaDoseTexto}>
                                    {formatarDataRelativa(proximaDose.data)} às {proximaDose.horario}
                                  </Text>
                                </View>
                                
                                <TouchableOpacity
                                    style={proximaDose.tomada ? styles.desmarcarButton : styles.tomarButton}
                                    onPress={() => toggleDoseTomada(proximaDose.id, proximaDose.tomada)}
                                  >
                                    <Text style={proximaDose.tomada ? styles.desmarcarButtonText : styles.tomarButtonText}>
                                      {proximaDose.tomada ? '✔️ Desmarcar' : '✔️ Tomei'}
                                    </Text>
                                </TouchableOpacity>
                                
                              </View>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>

        {/* MODAL DETALHES */}
        <Modal
          animationType="slide"
          transparent={true}
          visible={pacienteModalVisible}
          onRequestClose={() => setPacienteModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContainer}>
              {selectedPaciente && (
                <>
                  <View style={styles.modalHeader}>
                    <Text style={styles.pacienteIcon}>👤</Text>
                    <Text style={styles.modalTitle}>{selectedPaciente}</Text>
                    <Text style={styles.modalSubtitle}>Cronograma Completo</Text>
                  </View>

                  <Text style={styles.sectionTitle}>Todas as Doses Futuras:</Text>

                  <ScrollView style={styles.dosesContainer}>
                    {getDosesParaModal().length > 0 ? (
                      getDosesParaModal().map((dose, index) => {
                        const doseSilenciada = dosesSilenciadasIds.includes(dose.id);
                        const medicamentoSilenciado = silenciadosIds.includes(dose.medicamentoId);
                        const isAtivo = !doseSilenciada && !medicamentoSilenciado;

                        return (
                          <View
                            key={index}
                            style={[
                              styles.doseItem,
                              index % 2 !== 0 && styles.doseItemOdd,
                              dose.tomada && styles.doseItemTomada,
                            ]}
                          >
                            <View style={styles.doseInfo}>
                              <View style={styles.doseInfoItem}>
                                <Text style={styles.medicamentoIcon}>💊</Text>
                                <Text style={[styles.medName, !isAtivo && styles.doseInativa]}>
                                  {dose.medicamento} (<Text style={styles.boldText}>{dose.dosagem}</Text> {getUnidadePorTipo(dose.tipo)})
                                </Text>
                              </View>

                              <View style={styles.doseInfoItem}>
                                <Text style={styles.infoIcon}>⏰</Text>
                                <Text style={[
                                  styles.doseText, 
                                  !isAtivo && styles.doseInativa, 
                                  styles.doseTimeColor
                                ]}>
                                  {formatarDataRelativa(dose.data)} às {dose.horario}
                                </Text>
                              </View>

                              <View style={styles.modalButtonsContainer}>
                                <TouchableOpacity
                                  style={[styles.modalButton, dose.tomada ? styles.desmarcarButtonModal : styles.tomarButtonModal]}
                                  onPress={() => toggleDoseTomada(dose.id, dose.tomada)} 
                                >
                                  <Text style={styles.modalButtonText}>
                                    {dose.tomada ? '✔️ Desmarcar como Tomada' : '✔️ Marcar como Tomada'}
                                  </Text>
                                </TouchableOpacity>
                              </View>
                              
                              <View style={styles.switchContainer}>
                                <Text style={styles.switchLabel}>
                                  {medicamentoSilenciado 
                                    ? "Medicamento silenciado" 
                                    : `Alarme desta dose: ${isAtivo ? "Ativo" : "Silenciado"}`
                                  }
                                </Text>
                                <Switch
                                  value={isAtivo}
                                  onValueChange={() => toggleDoseIndividual(dose.id)} 
                                  trackColor={{ false: "#767577", true: "#2A5298" }}
                                  thumbColor={"#f4f3f4"}
                                  disabled={medicamentoSilenciado}
                                  accessibilityLabel={`Ativar ou silenciar este horário de ${dose.medicamento}`}
                                />
                              </View>
                            </View>
                          </View>
                        );
                      })
                    ) : (
                      <Text style={styles.emptyModalMessage}>Nenhuma dose futura para este paciente.</Text>
                    )}
                  </ScrollView>

                  <TouchableOpacity
                    style={styles.closeButton}
                    onPress={() => setPacienteModalVisible(false)}
                  >
                    <Text style={styles.closeButtonText}>Fechar</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        </Modal>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  containerMain: {
    flex: 1,
    backgroundColor: '#054F77',
  },
  container: {
    flex: 1,
    backgroundColor: '#0A7AB8',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#0e7ab5ff',
  },
  subtitle: {
    fontSize: 18,
    color: 'white',
    textAlign: 'center',
    fontWeight: '600',
  },
  scrollContainer: {
    flexGrow: 1,
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 20,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 10,
    marginTop: 50,
  },
  emptyIcon: {
    fontSize: 60,
    marginBottom: 20,
  },
  emptyMessage: {
    color: 'white',
    fontSize: 16,
    textAlign: 'center',
  },
  pacienteCard: {
    backgroundColor: '#FFF',
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  pacienteIcon: {
    fontSize: 32,
    color: '#2A5298',
  },
  pacienteNome: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#054F77',
    marginLeft: 10,
    flex: 1,
  },
  indicatorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(42, 82, 152, 0.1)',
    borderRadius: 20,
    paddingVertical: 5,
    paddingHorizontal: 10,
  },
  indicatorText: {
    fontSize: 12,
    color: '#2A5298',
    fontWeight: 'bold',
  },
  indicatorArrow: {
    fontSize: 16,
    marginLeft: 5,
  },
  medicamentoCount: {
    fontSize: 14,
    color: '#666',
    marginBottom: 10,
    paddingLeft: 42,
  },
  medicamentoItem: {
    backgroundColor: '#F8F8F8',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  medicamentoItemInativo: {
    backgroundColor: '#E0E0E0',
    borderColor: '#C0C0C0',
  },
  medicamentoHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  medicamentoInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  medicamentoIcon: {
    fontSize: 20,
  },
  medicamentoNomeItem: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 8,
  },
  medicamentoNomeInativo: {
    color: '#777',
  },
  silenceIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 15,
    backgroundColor: 'rgba(42, 82, 152, 0.05)',
  },
  notificationIcon: {
    fontSize: 20,
  },
  silenceText: {
    fontSize: 12,
    color: '#2A5298',
    fontWeight: 'bold',
    marginLeft: 5,
  },
  silenceTextInativo: {
    color: '#AAAAAA',
  },
  infoContainer: {
    marginTop: 5,
    paddingLeft: 28,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  infoIcon: {
    fontSize: 16,
  },
  infoText: {
    fontSize: 14,
    color: '#555',
    marginLeft: 5,
  },
  infoTextInativo: {
    color: '#999',
  },
  proximaDoseContainer: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  proximaDoseTexto: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#2A5298',
    marginLeft: 5,
  },
  tomarButton: {
    backgroundColor: '#4CAF50',
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  tomarButtonText: {
    color: 'white',
    fontSize: 13,
    fontWeight: 'bold',
  },
  desmarcarButton: {
    backgroundColor: '#FF5252',
    paddingVertical: 8,
    paddingHorizontal: 15,
    borderRadius: 20,
    alignSelf: 'flex-start',
  },
  desmarcarButtonText: {
    color: 'white',
    fontSize: 13,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  modalContainer: {
    width: '90%',
    maxHeight: '80%',
    borderRadius: 20,
    padding: 20,
    elevation: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    backgroundColor: '#F8FBFF',
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#054F77',
    marginTop: 10,
  },
  modalSubtitle: {
    fontSize: 16,
    color: '#666',
    marginTop: 5,
    textAlign: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#054F77',
    marginBottom: 10,
    marginTop: 15,
  },
  dosesContainer: {
    maxHeight: '60%',
  },
  doseItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  doseItemOdd: {
    backgroundColor: '#F0F8FF',
  },
  doseItemTomada: {
    backgroundColor: 'rgba(76, 175, 80, 0.1)',
    borderColor: '#4CAF50',
  },
  doseInfo: {
    marginBottom: 5,
  },
  doseInfoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
  },
  medName: {
    fontSize: 15,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 8,
  },
  doseInativa: {
    color: '#999',
    textDecorationLine: 'line-through',
  },
  doseText: {
    fontSize: 14,
    color: '#555',
    marginLeft: 8,
  },
  doseTimeColor: {
    color: '#2A5298',
    fontWeight: 'bold',
  },
  modalButtonsContainer: {
    marginTop: 10,
    marginBottom: 10,
  },
  modalButton: {
    paddingVertical: 10,
    paddingHorizontal: 15,
    borderRadius: 20,
    alignItems: 'center',
  },
  tomarButtonModal: {
    backgroundColor: '#4CAF50',
  },
  desmarcarButtonModal: {
    backgroundColor: '#FF5252',
  },
  modalButtonText: {
    color: 'white',
    fontSize: 14,
    fontWeight: 'bold',
  },
  switchContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#EFEFEF',
  },
  switchLabel: {
    fontSize: 14,
    color: '#555',
    fontWeight: 'bold',
  },
  closeButton: {
    backgroundColor: '#054F77',
    paddingVertical: 12,
    borderRadius: 25,
    marginTop: 20,
    alignItems: 'center',
    elevation: 3,
  },
  closeButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  emptyModalMessage: {
    textAlign: 'center',
    color: '#666',
    fontSize: 16,
    marginTop: 20,
  },
  boldText: {
    fontWeight: 'bold',
  },
});

export default MedicamentosAtivosScreen;