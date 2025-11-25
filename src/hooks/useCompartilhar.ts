import { useState, useEffect } from 'react';
import { Platform, Linking, Share, Alert } from 'react-native';

interface CompartilharData {
  enviar_app: string;
  rede_social: string;
}

const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRIC6xzo4SkJyXIDWffs6hS1X0Uo3S9glMf4DMrBtz8d4QHDVYB5_afHfTS9mdbe7alDcU2wFWZZvXn/pub?gid=182224173&single=true&output=csv';

/**
 * Parser CSV robusto que lida com vírgulas dentro de valores e campos vazios
 */
const parseCSV = (text: string): CompartilharData | null => {
  try {
    const lines = text.trim().split('\n');
    if (lines.length < 2) {
      console.warn('CSV vazio ou inválido');
      return null;
    }

    // Parse da primeira linha (headers)
    const headerLine = lines[0];
    const headers = parseCSVLine(headerLine);
    
    // Parse da segunda linha (valores)
    const valueLine = lines[1];
    const values = parseCSVLine(valueLine);

    if (headers.length === 0 || values.length === 0) {
      console.warn('Headers ou valores vazios');
      return null;
    }

    // Cria objeto com os dados
    const data: Partial<CompartilharData> = {};
    headers.forEach((header, index) => {
      const key = header.trim().toLowerCase();
      if (key === 'enviar_app' || key === 'rede_social') {
        (data as any)[key] = values[index]?.trim() || '';
      }
    });

    console.log('📊 Dados de compartilhamento parseados:', data);

    return data as CompartilharData;
  } catch (error) {
    console.error('Erro ao parsear CSV:', error);
    return null;
  }
};

/**
 * Parse de uma linha CSV considerando aspas e vírgulas
 */
const parseCSVLine = (line: string): string[] => {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }

  result.push(current.trim());
  return result;
};

const useCompartilhar = () => {
  const [data, setData] = useState<CompartilharData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCompartilharData();
  }, []);

  const fetchCompartilharData = async () => {
    try {
      setLoading(true);
      setError(null);

      console.log('📥 Buscando dados de compartilhamento...');
      const response = await fetch(CSV_URL);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const csvText = await response.text();
      console.log('📄 CSV recebido, tamanho:', csvText.length);

      const parsedData = parseCSV(csvText);
      
      if (parsedData) {
        console.log('✅ Dados carregados com sucesso');
        setData(parsedData);
      } else {
        setError('Erro ao processar dados');
        console.error('❌ Falha ao parsear CSV');
      }
    } catch (err) {
      console.error('❌ Erro ao buscar dados:', err);
      setError('Não foi possível carregar os dados');
    } finally {
      setLoading(false);
    }
  };

  /**
   * 📲 Recomendar para um amigo específico
   * Mensagem direta e objetiva, ideal para enviar via WhatsApp, e-mail, SMS
   */
  const compartilharApp = async (): Promise<void> => {
    console.log('📤 Iniciando compartilhamento do app...');

    if (!data || !data.enviar_app) {
      console.warn('⚠️ Link de compartilhamento não disponível');
      Alert.alert('Erro', 'Link de compartilhamento não disponível.');
      return;
    }

    try {
      const mensagem = `Oi! 👋 Descobri um app muito útil chamado DoseCerta que ajuda a lembrar dos horários dos medicamentos. Dá uma olhada: ${data.enviar_app}`;
      
      console.log('📨 Compartilhando:', mensagem.substring(0, 50) + '...');

      await Share.share({
        message: mensagem,
        url: Platform.OS === 'ios' ? data.enviar_app : undefined,
        title: 'Recomendo o DoseCerta',
      });

      console.log('✅ Compartilhamento realizado');
    } catch (err) {
      console.error('❌ Erro ao compartilhar:', err);
      Alert.alert('Erro', 'Não foi possível compartilhar o app.');
    }
  };

  /**
   * 📢 Publicar nas redes sociais
   * Mensagem mais elaborada e promocional para posts públicos
   */
  const divulgarNasRedes = async (): Promise<void> => {
    console.log('🌐 Abrindo link de redes sociais...');

    if (!data || !data.rede_social) {
      console.warn('⚠️ Link de redes sociais não disponível');
      
      // Fallback: usa o link do app se o link de rede social não estiver disponível
      if (data?.enviar_app) {
        const mensagem = `💊 Estou usando o DoseCerta e tem sido incrível! 

O app me ajuda a nunca esquecer dos meus medicamentos, com lembretes na hora certa e controle completo do tratamento. 

Se você ou alguém da família precisa organizar remédios, recomendo muito! 👇

${data.enviar_app}

#DoseCerta #Saúde #Medicamentos #Organização`;

        try {
          await Share.share({
            message: mensagem,
            url: Platform.OS === 'ios' ? data.enviar_app : undefined,
            title: 'Publicar sobre o DoseCerta',
          });
          console.log('✅ Compartilhamento nas redes realizado');
          return;
        } catch (err) {
          console.error('❌ Erro ao compartilhar:', err);
          Alert.alert('Erro', 'Não foi possível compartilhar nas redes sociais.');
          return;
        }
      }
      
      Alert.alert('Aviso', 'Link de rede social não configurado.');
      return;
    }

    try {
      console.log('🔗 Tentando abrir:', data.rede_social);
      
      const supported = await Linking.canOpenURL(data.rede_social);
      console.log('✅ Link suportado?', supported);

      if (supported) {
        await Linking.openURL(data.rede_social);
        console.log('✅ Link aberto com sucesso');
      } else {
        console.warn('⚠️ Link não suportado');
        Alert.alert('Erro', 'Não foi possível abrir o link da rede social.');
      }
    } catch (err) {
      console.error('❌ Erro ao abrir rede social:', err);
      Alert.alert('Erro', 'Ocorreu um erro ao tentar abrir a rede social.');
    }
  };

  return {
    data,
    loading,
    error,
    compartilharApp,    // 🤝 Recomendar para um amigo
    divulgarNasRedes,   // 📢 Abrir link de divulgação ou compartilhar
    refetch: fetchCompartilharData,
  };
};

export default useCompartilhar;

// ============================================================================
// 📚 DOCUMENTAÇÃO DE USO
// ============================================================================
//
// DIFERENÇAS ENTRE AS FUNÇÕES:
//
// 1️⃣ compartilharApp() - Recomendar para amigo
//    - Mensagem: Tom pessoal e direto
//    - Uso: Enviar para 1 pessoa específica
//    - Canais: WhatsApp, Telegram, e-mail, SMS
//    - Exemplo: "Oi! Descobri um app muito útil..."
//
// 2️⃣ divulgarNasRedes() - Publicar ou abrir link de divulgação
//    - Ação: Abre link configurado (teste interno, página, etc)
//    - Fallback: Se não houver link, compartilha com mensagem promocional
//    - Uso: Acesso a conteúdo específico ou post público
//    - Exemplo: Abre link de teste ou compartilha mensagem elaborada
//
// ============================================================================