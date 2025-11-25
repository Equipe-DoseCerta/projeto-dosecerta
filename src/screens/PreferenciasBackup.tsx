import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  Animated,
  StatusBar,
  ScrollView,
  AlertButton,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import LinearGradient from 'react-native-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import DocumentPicker from 'react-native-document-picker';
import {
  executarBackupRapido,
  executarBackupEmPasta,
  executarRestauracao,
  obterUltimoBackup,
  listarBackupsDisponiveis,
  formatarTamanhoArquivo,
} from '../services/backupManager';
import { reinicializarBancoDados } from '../database/database';

interface BackupFile {
  name: string;
  path: string;
  size: number;
  date: Date;
}

const PreferenciasBackup = () => {
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [backups, setBackups] = useState<BackupFile[]>([]);
  
  const scaleAnim1 = useRef(new Animated.Value(1)).current;
  const scaleAnim2 = useRef(new Animated.Value(1)).current;
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start();
  }, [fadeAnim]);

  const carregarInformacoes = async () => {
    try {
      setLastBackup(await obterUltimoBackup());
      setBackups(await listarBackupsDisponiveis());
    } catch (error) {
      console.error(error);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      carregarInformacoes();
    }, [])
  );

  const animateButton = (scaleAnim: Animated.Value) => {
    Animated.sequence([
      Animated.timing(scaleAnim, { toValue: 0.95, duration: 100, useNativeDriver: true }),
      Animated.timing(scaleAnim, { toValue: 1, duration: 100, useNativeDriver: true }),
    ]).start();
  };

  // --- AÇÕES DE BACKUP ---

  const handleMenuCriarBackup = () => {
    animateButton(scaleAnim1);
    
    Alert.alert(
      '💾 Como deseja salvar?',
      'Escolha a melhor opção para você:',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: '📂 Escolher Pasta (Exportar)',
          onPress: iniciarBackupManual,
        },
        {
          text: '⚡ Backup Rápido (Recomendado)',
          onPress: iniciarBackupRapido,
        },
      ]
    );
  };

  const iniciarBackupRapido = async () => {
    setIsProcessing(true);
    try {
      const result = await executarBackupRapido();
      if (result.success) {
        Alert.alert('✅ Sucesso!', `Backup salvo em:\n${result.path}\n\n(Mantemos apenas os 3 últimos para economizar espaço)`);
        await carregarInformacoes();
      } else {
        Alert.alert('❌ Erro', result.error);
      }
    } catch {
      Alert.alert('❌ Erro', 'Falha desconhecida.');
    } finally {
      setIsProcessing(false);
    }
  };

  const iniciarBackupManual = async () => {
    try {
      const result = await DocumentPicker.pickDirectory();
      if (result && result.uri) {
        setIsProcessing(true);
        
        Alert.alert('⚠️ Aviso', 'Caso ocorra erro de permissão, tente usar a opção "Backup Rápido" que é otimizada para Android.');
        
        const res = await executarBackupEmPasta(result.uri, false); // false = sem rotação automática
        
        if (res.success) {
            Alert.alert('✅ Sucesso', 'Backup exportado com sucesso!');
            await carregarInformacoes();
        } else {
            Alert.alert('❌ Erro', res.error || 'Falha ao salvar na pasta selecionada.');
        }
        
        setIsProcessing(false);
      }
    } catch (err) {
      if (!DocumentPicker.isCancel(err)) {
        Alert.alert('Cancelado');
      }
    }
  };
  

  // --- AÇÕES DE RESTAURAÇÃO ---

  const handleMenuRestaurar = async () => {
    animateButton(scaleAnim2);
    await carregarInformacoes(); // Atualiza lista

    if (backups.length === 0) {
        buscarBackupExterno();
        return;
    }

    const opcoes: AlertButton[] = backups.slice(0, 3).map((b, index) => {
        let icone = '⚪';
        if (index === 0) icone = '🟢 (Recente)';
        else if (index === 1) icone = '🔵';
        
        return {
            text: `${icone} ${b.date.toLocaleDateString('pt-BR')} às ${b.date.getHours()}:${String(b.date.getMinutes()).padStart(2, '0')}`,
            onPress: () => confirmarRestauracao(b.path, b.name),
        };
    });

    opcoes.push({
        text: '📂 Buscar em Outro Local...',
        onPress: buscarBackupExterno,
    });

    opcoes.push({ text: 'Cancelar', style: 'cancel' });

    Alert.alert(
        '♻️ Restaurar Backup',
        'Escolha um ponto de restauração:',
        opcoes
    );
  };

  const buscarBackupExterno = async () => {
    try {
        const res = await DocumentPicker.pickSingle({
            type: [DocumentPicker.types.allFiles],
            copyTo: 'cachesDirectory',
        });
        
        if (res.fileCopyUri) {
            confirmarRestauracao(res.fileCopyUri, res.name || 'arquivo externo');
        }
    } catch {
        // Cancelado
    }
  };

  const confirmarRestauracao = (path: string, nome: string) => {
    Alert.alert(
        '⚠️ Atenção!',
        `Isso APAGARÁ os dados atuais e restaurará:\n"${nome}"\n\nTem certeza?`,
        [
            { text: 'Cancelar', style: 'cancel' },
            { 
                text: 'SIM, RESTAURAR', 
                style: 'destructive',
                onPress: async () => {
                    setIsProcessing(true);
                    const res = await executarRestauracao(path);
                    if (res.success) {
                        await reinicializarBancoDados();
                        await carregarInformacoes();
                        Alert.alert('✅ Sucesso', 'Dados restaurados com sucesso!');
                    } else {
                        Alert.alert('❌ Erro', res.error || 'Falha na restauração');
                    }
                    setIsProcessing(false);
                },
            },
        ]
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['bottom']}>
      <StatusBar barStyle="light-content" backgroundColor="#054F77" />
      <LinearGradient colors={['#054F77', '#0A7AB8']} style={styles.container}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
            
            {/* CABEÇALHO */}
            <View style={styles.headerContainer}>
                <Text style={styles.headerTitle}>Segurança dos Dados</Text>
                <Text style={styles.headerSub}>Mantenha suas informações seguras</Text>
            </View>

            {/* CARD CRIAR BACKUP */}
            <View style={styles.actionCard}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardEmoji}>💾</Text>
                <View>
                  <Text style={styles.cardTitle}>Fazer Backup</Text>
                  <Text style={styles.cardSubtitle}>Salvar cópia de segurança agora</Text>
                </View>
              </View>

              <View style={styles.cardInfo}>
                <Text style={styles.infoText}>
                  Último backup: <Text style={styles.boldText}>{lastBackup ? new Date(lastBackup).toLocaleDateString() : 'Nunca'}</Text>
                </Text>
                <Text style={styles.infoTip}>
                  O "Backup Rápido" salva automaticamente na pasta Downloads e mantém os 3 últimos arquivos.
                </Text>
              </View>

              <Animated.View style={{ transform: [{ scale: scaleAnim1 }] }}>
                <TouchableOpacity
                  style={[styles.actionButton, isProcessing && styles.disabled]}
                  onPress={handleMenuCriarBackup}
                  disabled={isProcessing}
                >
                  <LinearGradient colors={['#4CAF50', '#45B049']} style={styles.btnGradient}>
                    <Text style={styles.btnText}>{isProcessing ? 'Salvando...' : 'Criar Novo Backup'}</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </Animated.View>
            </View>

            {/* CARD RESTAURAR */}
            <View style={styles.actionCard}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardEmoji}>♻️</Text>
                <View>
                  <Text style={styles.cardTitle}>Restaurar Dados</Text>
                  <Text style={styles.cardSubtitle}>Recuperar informações antigas</Text>
                </View>
              </View>

              <View style={styles.cardInfo}>
                {backups.length > 0 ? (
                    <View>
                        <Text style={styles.infoTextBold}>Backups Automáticos:</Text>
                        {backups.slice(0, 3).map((b, i) => (
                            <Text key={i} style={styles.backupItem}>
                                {i === 0 ? '🟢' : '⚪'} {b.date.toLocaleDateString()} ({formatarTamanhoArquivo(b.size)})
                            </Text>
                        ))}
                    </View>
                ) : (
                    <Text style={styles.infoText}>Nenhum backup automático encontrado.</Text>
                )}
              </View>

              <Animated.View style={{ transform: [{ scale: scaleAnim2 }] }}>
                <TouchableOpacity
                  style={[styles.actionButton, isProcessing && styles.disabled]}
                  onPress={handleMenuRestaurar}
                  disabled={isProcessing}
                >
                   <LinearGradient colors={['#FF6B6B', '#FF5252']} style={styles.btnGradient}>
                    <Text style={styles.btnText}>Restaurar Backup</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </Animated.View>
            </View>

        </ScrollView>
      </LinearGradient>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: '#054F77' },
  container: { flex: 1 },
  scrollContent: { padding: 20 },
  headerContainer: { marginBottom: 20, marginTop: 10 },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  headerSub: { fontSize: 14, color: '#E0E0E0' },
  
  actionCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    elevation: 4,
    shadowColor: '#000', shadowOpacity: 0.1, shadowRadius: 10,
  },
  cardHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 15 },
  cardEmoji: { fontSize: 32, marginRight: 15 },
  cardTitle: { fontSize: 18, fontWeight: 'bold', color: '#333' },
  cardSubtitle: { fontSize: 13, color: '#666' },
  
  cardInfo: {
    backgroundColor: '#F5F7FA',
    padding: 12,
    borderRadius: 8,
    marginBottom: 15,
  },
  infoText: { fontSize: 13, color: '#555' },
  infoTextBold: { fontSize: 13, color: '#333', fontWeight: 'bold', marginBottom: 4 },
  boldText: { fontWeight: 'bold' },
  infoTip: { fontSize: 11, color: '#888', marginTop: 5, fontStyle: 'italic' },
  backupItem: { fontSize: 12, color: '#444', marginTop: 2 },
  
  actionButton: { borderRadius: 12, overflow: 'hidden', elevation: 2 },
  disabled: { opacity: 0.6 },
  btnGradient: { padding: 16, alignItems: 'center' },
  btnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
});

export default PreferenciasBackup;