import React, { useState, useRef, useEffect } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  TextInput, 
  TouchableOpacity, 
  ScrollView, 
  KeyboardAvoidingView, 
  Platform, 
  Modal, 
  Keyboard, 
  Alert,
  Dimensions
} from 'react-native';

import DateTimePicker from '@react-native-community/datetimepicker';
import { Picker } from '@react-native-picker/picker';
import LinearGradient from 'react-native-linear-gradient';
import { useNavigation } from '@react-navigation/native'; 
import { insertMedicamento as insertMedicamentoDB, Medicamento, registrarDoseTomada } from '../database/database';
import NativeAlarmService from '../services/NativeAlarmService';

type ErrorState = {
  nomePaciente: boolean;
  nome: boolean;
  dosagem: boolean;
  tipo: boolean;
  intervalo_horas: boolean;
  duracaoTratamento: boolean;
  horario_inicial: boolean;
  dataInicio: boolean;
};

// --- Funções de Capitalização ---

const formatarNome = (texto: string): string => {
  if (!texto) return '';
  
  const preposicoes = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'para', 'por', 'com', 'a', 'o', 'as', 'os']);
  
  return texto
    .toLowerCase()
    .split(' ')
    .map((palavra, index) => {
      if (!palavra) return '';
      
      if (index === 0) {
        return palavra.charAt(0).toUpperCase() + palavra.slice(1);
      }
      
      if (preposicoes.has(palavra)) {
        return palavra;
      }
      
      return palavra.charAt(0).toUpperCase() + palavra.slice(1);
    })
    .join(' ');
};

const capitalizarPrimeiraLetra = (texto: string): string => {
  if (!texto || texto.length === 0) return texto;
  return texto.charAt(0).toUpperCase() + texto.slice(1).toLowerCase();
};

// 🆕 NOVA FUNÇÃO: Registra automaticamente doses passadas como "Tomadas"
const registrarDosesPassadasComoTomadas = async (
  medicamentoId: number,
  dataInicio: string,
  horarioInicial: string,
  intervaloHoras: number,
  duracaoDias: number
): Promise<void> => {
  try {
    console.log('🔄 [AUTO-REGISTRO] Iniciando registro automático de doses passadas...');
    
    const [dia, mes, ano] = dataInicio.split('/').map(Number);
    const [hora, minuto] = horarioInicial.split(':').map(Number);
    const inicioTratamento = new Date(ano, mes - 1, dia, hora, minuto);
    const agora = new Date();
    
    const totalHorasTratamento = duracaoDias * 24;
    const totalDoses = Math.ceil(totalHorasTratamento / intervaloHoras);
    
    let dosesRegistradas = 0;
    
    for (let i = 0; i < totalDoses; i++) {
      const doseTime = new Date(inicioTratamento.getTime() + i * intervaloHoras * 60 * 60 * 1000);
      
      // ✅ Se a dose é no passado, registra como "Tomada"
      if (doseTime.getTime() < agora.getTime()) {
        const doseId = `${medicamentoId}-${doseTime.getTime()}`;
        const horario = `${doseTime.getHours().toString().padStart(2, '0')}:${doseTime.getMinutes().toString().padStart(2, '0')}`;
        const dataStr = doseTime.toISOString().split('T')[0];
        
        await registrarDoseTomada(medicamentoId, doseId, horario, dataStr);
        dosesRegistradas++;
        
        console.log(`✅ [AUTO-REGISTRO] Dose ${doseId} registrada como TOMADA (${horario} - ${dataStr})`);
      }
    }
    
    console.log(`🎉 [AUTO-REGISTRO] Total de ${dosesRegistradas} doses passadas registradas automaticamente!`);
  } catch (error) {
    console.error('❌ [AUTO-REGISTRO] Erro ao registrar doses passadas:', error);
    // Não bloqueia o cadastro se houver erro no auto-registro
  }
};

// --------------------------------------------------------------------------------

const CadastroMedicamento = () => {
  const navigation = useNavigation();
  const scrollViewRef = useRef<ScrollView>(null);
  
  const nomePacienteRef = useRef<TextInput>(null);
  const nomeRef = useRef<TextInput>(null);
  const dosagemRef = useRef<TextInput>(null);
  const duracaoRef = useRef<TextInput>(null);
  const notasRef = useRef<TextInput>(null);
  
  const [nomePaciente, setNomePaciente] = useState('');
  const [nome, setNome] = useState('');
  const [dosagem, setDosagem] = useState('');
  const [tipo, setTipo] = useState('');
  const [unidade, setUnidade] = useState('');
  const [intervalo_horas, setIntervaloHoras] = useState<number | null>(null);
  const [duracaoTratamento, setDuracaoTratamento] = useState('');
  const [horario_inicial, setHorarioInicial] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [notas, setNotas] = useState('');
  
  const [modalVisible, setModalVisible] = useState(false);
  const [modalMessage, setModalMessage] = useState('');
  const [afterModalAction, setAfterModalAction] = useState<string | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  const [errors, setErrors] = useState<ErrorState>({
    nomePaciente: false, nome: false, dosagem: false, tipo: false, intervalo_horas: false,
    duracaoTratamento: false, horario_inicial: false, dataInicio: false,
  });

  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener(
      'keyboardDidShow',
      (e) => {
        setKeyboardHeight(e.endCoordinates.height);
      }
    );
    
    const keyboardDidHideListener = Keyboard.addListener(
      'keyboardDidHide',
      () => {
        setKeyboardHeight(0);
      }
    );

    return () => {
      keyboardDidShowListener?.remove();
      keyboardDidHideListener?.remove();
    };
  }, []);

  const tiposMedicamento = [
    'Comprimido', 'Cápsula', 'Líquido', 'Pomada', 'Injeção', 'Spray', 'Gotas', 'Supositório'
  ];

  const frequencias = [
    { label: 'A cada 2 horas', value: 2 }, 
    { label: 'A cada 4 horas', value: 4 }, 
    { label: 'A cada 6 horas (4x/dia)', value: 6 }, 
    { label: 'A cada 8 horas (3x/dia)', value: 8 }, 
    { label: 'A cada 12 horas (2x/dia)', value: 12 }, 
    { label: 'A cada 24 horas (Diária)', value: 24 },     
    { label: 'A cada 48 horas (A cada 2 dias)', value: 48 }, 
    { label: 'A cada 72 horas (A cada 3 dias)', value: 72 },
  ];

  const unidadesPorTipo: Record<string, string> = {
    comprimido: 'un', cápsula: 'un', líquido: 'ml', pomada: 'g', injeção: 'ml', 
    spray: 'jato', gotas: 'gotas', supositório: 'un',
  };

  const limparFormulario = () => {
    setNomePaciente(''); setNome(''); setDosagem(''); setTipo(''); setUnidade(''); setIntervaloHoras(null); 
    setDuracaoTratamento(''); setHorarioInicial(''); setDataInicio(''); setNotas('');
    setErrors({
      nomePaciente: false, nome: false, dosagem: false, tipo: false, intervalo_horas: false,
      duracaoTratamento: false, horario_inicial: false, dataInicio: false,
    });
  };

  const validarESalvar = async () => {
    let hasError = false;
    const newErrors = {...errors};

    const nomePacienteFormatado = formatarNome(nomePaciente);
    const nomeFormatado = formatarNome(nome);
    const notasFormatada = capitalizarPrimeiraLetra(notas);

    setNomePaciente(nomePacienteFormatado);
    setNome(nomeFormatado);
    setNotas(notasFormatada);

    const camposObrigatorios = [
      {campo: 'nomePaciente', valor: nomePacienteFormatado.trim()}, 
      {campo: 'nome', valor: nomeFormatado.trim()},
      {campo: 'dosagem', valor: dosagem}, 
      {campo: 'tipo', valor: tipo},
      {campo: 'intervalo_horas', valor: intervalo_horas}, 
      {campo: 'duracaoTratamento', valor: duracaoTratamento},
      {campo: 'horario_inicial', valor: horario_inicial}, 
      {campo: 'dataInicio', valor: dataInicio},
    ];

    camposObrigatorios.forEach(({campo, valor}) => {
      const isEmpty = valor === '' || valor === null || (typeof valor === 'string' && valor.length === 0);
      newErrors[campo as keyof ErrorState] = isEmpty;
      if (isEmpty) hasError = true;
    });

    const dosagemNum = parseFloat(dosagem.replace(',', '.'));
    if (isNaN(dosagemNum) || dosagemNum <= 0) { 
      newErrors.dosagem = true; 
      hasError = true; 
    }
    const duracaoNum = parseInt(duracaoTratamento, 10);
    if (isNaN(duracaoNum) || duracaoNum <= 0) { 
      newErrors.duracaoTratamento = true; 
      hasError = true; 
    }

    setErrors(newErrors);

    if (hasError) {
      Alert.alert(
        '🛑 Erro de Cadastro',
        'Não foi possível salvar o medicamento devido a campos obrigatórios incompletos ou inválidos.\n\n' +
        'Por favor, verifique todos os campos destacados em vermelho e tente novamente.',
        [
          { text: 'Entendi', style: 'cancel' }
        ],
        { cancelable: false }
      );
      return false;
    }

    try {
      const duracao_dias = duracaoNum;
      const dosesTotais = Math.ceil((duracao_dias * 24) / intervalo_horas!);

      const medicamento: Omit<Medicamento, 'id'> = {
        nomePaciente: nomePacienteFormatado.trim(),
        nome: nomeFormatado.trim(),
        dosagem: dosagemNum.toString(), 
        tipo, 
        unidade: unidadesPorTipo[tipo] || 'un',
        duracaoTratamento: duracao_dias,
        horario_inicial, 
        dataInicio, 
        intervalo_horas: intervalo_horas!, 
        notas: notasFormatada.trim() || '',
        dosesTotais, 
        ativo: true
      };

      const medicamentoId = await insertMedicamentoDB(medicamento);
      console.log('✅ Medicamento salvo no banco, ID:', medicamentoId);

      const medicamentoCompleto: Medicamento = {
        ...medicamento,
        id: medicamentoId as number
      };

      // 🆕 PASSO 1: Registrar automaticamente doses passadas como "Tomadas"
      console.log('📝 Registrando doses passadas automaticamente...');
      await registrarDosesPassadasComoTomadas(
        medicamentoId as number,
        dataInicio,
        horario_inicial,
        intervalo_horas!,
        duracao_dias
      );

      // 🆕 PASSO 2: Agendar alarmes APENAS para doses futuras
      console.log('📅 Agendando alarmes nativos...');
      await NativeAlarmService.agendarTodosAlarmes(medicamentoCompleto);
      console.log('✅ Alarmes nativos agendados com sucesso!');

      return true;
    } catch (error) {
      console.error('❌ Erro ao salvar medicamento ou agendar alarmes:', error);
      Alert.alert(
        '❌ Erro na Operação', 
        'Ocorreu um erro inesperado ao salvar o medicamento ou agendar os lembretes.\n\n' +
        'Por favor, revise os dados e tente novamente.',
        [
          { text: 'Tentar Novamente', style: 'default' }
        ]
      );
      return false; 
    }
  };

  const handleSalvar = async () => {
    if (await validarESalvar()) {
      showSuccessModal('Medicamento cadastrado com sucesso!', 'goBack');
    }
  };

  const handleAdicionarOutro = async () => {
    if (await validarESalvar()) {
      showSuccessModal('Medicamento cadastrado! Adicione o próximo.', 'addAnother');
    }
  };

  const showTimepicker = () => setShowTimePicker(true);
  const showDatepicker = () => setShowDatePicker(true);

  const onChangeTime = (_event: any, selectedDate?: Date) => {
    setShowTimePicker(false);
    if (selectedDate) {
      const horas = selectedDate.getHours().toString().padStart(2, '0');
      const minutos = selectedDate.getMinutes().toString().padStart(2, '0');
      setHorarioInicial(`${horas}:${minutos}`);
      setErrors({...errors, horario_inicial: false});
    }
  };

  const onChangeDate = (_event: any, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (selectedDate) {
      const dia = selectedDate.getDate().toString().padStart(2, '0');
      const mes = (selectedDate.getMonth() + 1).toString().padStart(2, '0');
      const ano = selectedDate.getFullYear();
      setDataInicio(`${dia}/${mes}/${ano}`);
      setErrors({...errors, dataInicio: false});
    }
  };

  const handleModalOK = () => {
    setModalVisible(false);
    if (afterModalAction === 'goBack') {
      limparFormulario();
      navigation.goBack();
    } else if (afterModalAction === 'addAnother') {
      limparFormulario();
      scrollViewRef.current?.scrollTo({ y: 0, animated: true }); 
    }
    setAfterModalAction(null);
  };
  
  const showSuccessModal = (message: string, action: string) => {
    setModalMessage(message);
    setAfterModalAction(action);
    setModalVisible(true);
  };
  
  const getDateFromTimeString = (): Date => {
    const now = new Date();
    if (horario_inicial) {
      const [hours, minutes] = horario_inicial.split(':').map(Number);
      now.setHours(hours, minutes, 0, 0);
    }
    return now;
  };

  const getDateFromDateString = (): Date => {
    if (dataInicio) {
      const [day, month, year] = dataInicio.split('/').map(Number);
      return new Date(year, month - 1, day);
    } else {
      return new Date();
    }
  };

  const floatingButtonStyle = {
    bottom: keyboardHeight > 0 ? keyboardHeight + 10 : rStyles.floatingButton.bottom
  };

  return (
    <LinearGradient
        colors={['#054F77', '#0A7AB8']}
        style={styles.container}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoidingView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <ScrollView 
          ref={scrollViewRef}
          contentContainerStyle={styles.scrollContainer}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.subtitle}>
            Preencha os dados com atenção para criar o plano de medicação.
          </Text>
          
          <View style={styles.formContainer}>
            <Text style={styles.label}>Nome do Paciente *</Text>
            <View style={[
              styles.inputContainer, 
              errors.nomePaciente && styles.errorField
            ]}>
              <TextInput
                ref={nomePacienteRef}
                style={styles.input}
                value={nomePaciente}
                onChangeText={(text) => {
                    setNomePaciente(text);
                    setErrors({...errors, nomePaciente: false});
                }}
                onBlur={() => {
                    setNomePaciente(formatarNome(nomePaciente));
                }}
                placeholder="Ex: Maria Pereira da Silva"
                placeholderTextColor="#999"
                returnKeyType="next"
                onSubmitEditing={() => nomeRef.current?.focus()}
                autoCapitalize="words"
                autoCorrect={false}
              />
            </View>

            <Text style={styles.label}>Nome do Medicamento *</Text>
            <View style={[
              styles.inputContainer, 
              errors.nome && styles.errorField
            ]}>
              <TextInput
                ref={nomeRef}
                style={styles.input}
                value={nome}
                onChangeText={(text) => {
                    setNome(text);
                    setErrors({...errors, nome: false});
                }}
                onBlur={() => {
                    setNome(formatarNome(nome));
                }}
                placeholder="Ex: Amoxicilina de Potássio"
                placeholderTextColor="#999"
                returnKeyType="next"
                onSubmitEditing={() => dosagemRef.current?.focus()}
                autoCapitalize="words"
                autoCorrect={false}
              />
            </View>
            
            <View style={styles.rowContainer}>
              <View style={styles.halfInput}>
                <Text style={styles.label}>Dosagem *</Text>
                <View style={[
                  styles.inputContainer, 
                  errors.dosagem && styles.errorField
                ]}>
                  <TextInput
                    ref={dosagemRef}
                    style={styles.input}
                    value={dosagem}
                    onChangeText={(text) => {
                        setDosagem(text.replace(',', '.')); 
                        setErrors({...errors, dosagem: false});
                    }}
                    placeholder="Ex: 500"
                    placeholderTextColor="#999"
                    keyboardType="decimal-pad"
                    returnKeyType="done"
                    onSubmitEditing={() => Keyboard.dismiss()}
                  />
                </View>
              </View>
              <View style={styles.halfInput}>
                <Text style={styles.label}>Unidade</Text>
                <View style={[styles.inputContainer, styles.disabledInput]}>
                  <Text style={styles.disabledText}>{unidade.toUpperCase() || 'UN'}</Text>
                </View>
              </View>
            </View>

            <Text style={styles.label}>Tipo de Medicamento *</Text>
            <View style={[ styles.pickerContainer, errors.tipo && styles.errorField ]}>
              <Picker
                selectedValue={tipo}
                style={styles.picker}
                onValueChange={(itemValue) => {
                  setTipo(itemValue as string);
                  setUnidade(unidadesPorTipo[itemValue as string] || '');
                  setErrors({...errors, tipo: false});
                }}
                dropdownIconColor="#054F77" 
              >
                <Picker.Item label="Selecione o tipo..." value="" color="#999" />
                {tiposMedicamento.map((tipoItem, index) => (
                  <Picker.Item 
                    key={index} 
                    label={tipoItem} 
                    value={tipoItem.toLowerCase()} 
                  />
                ))}
              </Picker>
            </View>
            
            <Text style={styles.label}>Frequência de Doses *</Text>
            <View style={[ styles.pickerContainer, errors.intervalo_horas && styles.errorField ]}>
              <Picker
                selectedValue={intervalo_horas}
                style={styles.picker}
                onValueChange={(itemValue) => {
                  setIntervaloHoras(itemValue as number);
                  setErrors({...errors, intervalo_horas: false});
                }}
                dropdownIconColor="#054F77"
              >
                <Picker.Item label="Selecione a frequência..." value={null} color="#999" />
                {frequencias.map((freq, index) => (
                  <Picker.Item 
                    key={index} 
                    label={freq.label} 
                    value={freq.value} 
                  />
                ))}
              </Picker>
            </View>

            <View style={styles.rowContainer}>
              <View style={styles.halfInput}>
                <Text style={styles.label}>Data de Início *</Text>
                <TouchableOpacity 
                  style={[ styles.dateTimeButton, errors.dataInicio && styles.errorField ]} 
                  onPress={showDatepicker}
                >
                  <Text style={dataInicio ? styles.dateTimeText : styles.dateTimePlaceholderText}>
                    {dataInicio || 'DD/MM/AAAA'}
                  </Text>
                </TouchableOpacity>
                {showDatePicker && (
                  <DateTimePicker
                    value={getDateFromDateString()}
                    mode="date"
                    display="default"
                    onChange={onChangeDate}
                  />
                )}
              </View>

              <View style={styles.halfInput}>
                <Text style={styles.label}>1ª Dose (H) *</Text>
                <TouchableOpacity 
                  style={[ styles.dateTimeButton, errors.horario_inicial && styles.errorField ]} 
                  onPress={showTimepicker}
                >
                    <Text style={horario_inicial ? styles.dateTimeText : styles.dateTimePlaceholderText}>
                      {horario_inicial || 'HH:MM'}
                    </Text>
                </TouchableOpacity>
                {showTimePicker && (
                  <DateTimePicker
                    value={getDateFromTimeString()}
                    mode="time"
                    is24Hour={true}
                    display="default"
                    onChange={onChangeTime}
                  />
                )}
              </View>
            </View>

            <Text style={styles.label}>Duração do Tratamento (dias) *</Text>
            <View style={[ styles.inputContainer, errors.duracaoTratamento && styles.errorField ]}>
              <TextInput
                ref={duracaoRef}
                style={styles.input}
                value={duracaoTratamento}
                onChangeText={(text) => {
                    setDuracaoTratamento(text);
                    setErrors({...errors, duracaoTratamento: false});
                }} 
                placeholder="Ex: 10"
                placeholderTextColor="#999"
                keyboardType="number-pad"
                returnKeyType="next"
                onSubmitEditing={() => notasRef.current?.focus()}
              />
            </View>

            <Text style={styles.label}>Notas Adicionais (Opcional)</Text>
            <View style={[styles.inputContainer, styles.multilineContainer]}>
              <TextInput
                ref={notasRef}
                style={[styles.input, styles.multilineInput]}
                value={notas}
                onChangeText={(text) => {
                    setNotas(text);
                }}
                onBlur={() => {
                  setNotas(capitalizarPrimeiraLetra(notas));
                }}
                placeholder="Observações importantes: tomar com alimento, evitar sol, etc."                  
                placeholderTextColor="#999"
                multiline
                numberOfLines={4}
                returnKeyType="done"
                blurOnSubmit={true}
                autoCapitalize="sentences"
                autoCorrect={true}
              />
            </View>
          </View>

          <View style={styles.buttonRow}>
            <TouchableOpacity 
              onPress={handleSalvar}
              style={styles.actionButton} 
            >
              <LinearGradient
                colors={['#FFB74D', '#FF9E44']} 
                style={styles.buttonGradient}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
              >
                <Text style={styles.actionButtonText}>Salvar e Voltar</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
        
      <TouchableOpacity 
        style={[styles.floatingButton, floatingButtonStyle]}
        onPress={handleAdicionarOutro}
      >
        <LinearGradient
          colors={['#4CAF50', '#2E7D32']} 
          style={styles.floatingButtonGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
        >
          <Text style={styles.floatingButtonText}>+</Text>
        </LinearGradient>
      </TouchableOpacity>

      <Modal
        animationType="fade"
        transparent={true}
        visible={modalVisible}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <LinearGradient
              colors={['#0A7AB8', '#054F77']}
              style={styles.modalContent}
            >
              <Text style={styles.modalText}>{modalMessage}</Text>
              <TouchableOpacity
                style={styles.modalButton}
                onPress={handleModalOK}
              >
                <Text style={styles.modalButtonText}>OK</Text>
              </TouchableOpacity>
            </LinearGradient>
          </View>
        </View>
      </Modal>
    </LinearGradient>
  );
};

// ✅ Sistema de Responsividade Otimizado
const { height, width } = Dimensions.get('window');

const isSmallDevice = height < 700;
const isTinyDevice = height < 600;
const isNarrowDevice = width < 360;

const scale = (size: number) => {
  if (isTinyDevice) return size * 0.85;
  if (isSmallDevice) return size * 0.92;
  return size;
};

const spacing = {
  xs: scale(4),
  sm: scale(6),
  md: scale(10),
  lg: scale(16),
  xl: scale(20),
};

const fontSize = {
  xs: scale(12),
  sm: scale(13),
  md: scale(14),
  lg: scale(16),
  xl: scale(18),
};

const rStyles = {
  floatingButton: {
    bottom: isSmallDevice ? (isTinyDevice ? 60 : 70) : 80,
    size: scale(52),
  },
  input: {
    height: scale(48),
  }
};

const styles = StyleSheet.create({
  container: { 
    flex: 1 
  },
  keyboardAvoidingView: { 
    flex: 1 
  },
  scrollContainer: { 
    padding: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: scale(100)
  },
  subtitle: { 
    fontSize: fontSize.md,
    color: 'rgba(255, 255, 255, 0.9)',
    textAlign: 'center',
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.md,
    fontStyle: 'italic',
    lineHeight: scale(22)
  },
  formContainer: { 
    backgroundColor: 'white',
    borderRadius: scale(15),
    padding: spacing.lg,
    marginBottom: spacing.md,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4
  },
  label: { 
    fontSize: fontSize.sm,
    color: '#054F77',
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    fontWeight: '700'
  },
  inputContainer: { 
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: scale(12),
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    height: rStyles.input.height,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    borderWidth: 1,
    borderColor: '#E0E0E0'
  },
  disabledInput: { 
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderColor: '#CCC'
  },
  disabledText: { 
    fontSize: fontSize.md,
    color: '#666',
    fontWeight: 'bold'
  },
  input: { 
    flex: 1,
    paddingVertical: Platform.OS === 'ios' ? spacing.md : spacing.sm,
    fontSize: fontSize.md,
    color: '#333',
    height: rStyles.input.height
  },
  multilineContainer: { 
    alignItems: 'flex-start',
    minHeight: scale(90),
    height: 'auto',
    paddingVertical: spacing.md
  },
  multilineInput: { 
    minHeight: scale(70),
    textAlignVertical: 'top',
    height: 'auto'
  },
  pickerContainer: { 
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: scale(12),
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    height: rStyles.input.height,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    borderWidth: 1,
    borderColor: '#E0E0E0'
  },
  picker: { 
    flex: 1,
    color: '#333',
    height: scale(75),
    paddingVertical: 0,
    fontSize: fontSize.md
  },
  dateTimeButton: { 
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: spacing.md,
    borderRadius: scale(12),
    marginBottom: spacing.sm,
    height: rStyles.input.height,
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    borderWidth: 1,
    borderColor: '#E0E0E0'
  },
  dateTimeText: { 
    fontSize: fontSize.md,
    color: '#333',
    fontWeight: '600'
  },
  dateTimePlaceholderText: { 
    fontSize: fontSize.md,
    color: '#999',
    fontWeight: '500'
  },
  rowContainer: { 
    flexDirection: isNarrowDevice ? 'column' : 'row',
    justifyContent: 'space-between',
    marginBottom: 0
  },
  halfInput: { 
    width: isNarrowDevice ? '100%' : '48%',
    marginBottom: isNarrowDevice ? spacing.sm : 0
  },
  buttonRow: { 
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: spacing.md,
    paddingBottom: spacing.sm
  },
  actionButton: { 
    width: '100%',
    borderRadius: scale(12),
    elevation: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8
  },
  buttonGradient: { 
    borderRadius: scale(12),
    padding: spacing.lg,
    alignItems: 'center'
  },
  actionButtonText: { 
    color: 'white',
    fontSize: fontSize.lg,
    fontWeight: '800',
    letterSpacing: 0.5
  },
  floatingButton: { 
    position: 'absolute',
    right: spacing.lg,
    bottom: rStyles.floatingButton.bottom,
    borderRadius: scale(30),
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 6
  },
  floatingButtonGradient: { 
    width: rStyles.floatingButton.size,
    height: rStyles.floatingButton.size,
    borderRadius: scale(30),
    alignItems: 'center',
    justifyContent: 'center'
  },
  floatingButtonText: { 
    color: 'white',
    fontSize: scale(28),
    fontWeight: 'bold',
    lineHeight: Platform.OS === 'ios' ? scale(36) : scale(32)
  },
  modalOverlay: { 
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)'
  },
  modalContainer: { 
    width: isNarrowDevice ? '90%' : '85%',
    maxWidth: 400,
    borderRadius: scale(15),
    overflow: 'hidden',
    elevation: 15
  },
  modalContent: { 
    padding: spacing.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.5)'
  },
  modalText: { 
    fontSize: fontSize.md,
    color: 'white',
    textAlign: 'center',
    marginBottom: spacing.lg,
    fontWeight: '600',
    lineHeight: scale(22)
  },
  modalButton: { 
    backgroundColor: '#FF9E44',
    borderRadius: scale(30),
    paddingVertical: spacing.md,
    paddingHorizontal: scale(32),
    elevation: 3
  },
  modalButtonText: { 
    color: 'white',
    fontSize: fontSize.md,
    fontWeight: '700'
  },
  errorField: { 
    borderWidth: 2,
    borderColor: '#FF5252',
    backgroundColor: '#FFF5F5'
  },
});

export default CadastroMedicamento;