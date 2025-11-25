import { useState, useEffect } from 'react';
import { Platform, Linking, Alert } from 'react-native';

interface AvalieData {
  titulo: string;
  descricao: string;
  linkAndroid: string;
  linkIOS: string;
}

const CSV_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vRIC6xzo4SkJyXIDWffs6hS1X0Uo3S9glMf4DMrBtz8d4QHDVYB5_afHfTS9mdbe7alDcU2wFWZZvXn/pub?gid=2115177793&single=true&output=csv';

/**
 * Parser CSV robusto que lida com vírgulas dentro de valores e campos vazios
 */
const parseCSV = (text: string): AvalieData | null => {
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
    const data: Partial<AvalieData> = {};
    headers.forEach((header, index) => {
      if (header in { titulo: '', descricao: '', linkAndroid: '', linkIOS: '', prioridade: '' }) {
        (data as any)[header] = values[index] || '';
      }
    });

    console.log('Dados parseados:', data);

    // Valida se tem os campos obrigatórios
    if (!data.linkAndroid && !data.linkIOS) {
      console.warn('Links das lojas não encontrados');
      return null;
    }

    return data as AvalieData;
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

/**
 * Converte URLs HTTP/HTTPS para esquemas nativos das lojas
 */
const convertToNativeStoreUrl = (url: string, platform: string): string => {
  if (!url || url.trim() === '') return '';

  // Android: Converte https://play.google.com para market://
  if (platform === 'android') {
    const playStoreRegex = /https?:\/\/play\.google\.com\/store\/apps\/details\?id=([^&]+)/;
    const match = url.match(playStoreRegex);
    
    if (match && match[1]) {
      const packageId = match[1];
      return `market://details?id=${packageId}`;
    }
  }

  // iOS: Converte https://apps.apple.com para itms-apps://
  if (platform === 'ios') {
    const appStoreRegex = /https?:\/\/apps\.apple\.com\/.*\/app\/id(\d+)/;
    const match = url.match(appStoreRegex);
    
    if (match && match[1]) {
      const appId = match[1];
      return `itms-apps://apps.apple.com/app/id${appId}`;
    }
  }

  return url;
};

const useAvalie = () => {
  const [avalieData, setAvalieData] = useState<AvalieData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchAvalieData();
  }, []);

  const fetchAvalieData = async () => {
    try {
      setLoading(true);
      setError(null);

      console.log('Buscando dados do CSV...');
      const response = await fetch(CSV_URL);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const csvText = await response.text();
      console.log('CSV recebido, tamanho:', csvText.length);

      const data = parseCSV(csvText);
      
      if (data) {
        console.log('Dados carregados com sucesso:', {
          titulo: data.titulo,
          linkAndroid: data.linkAndroid,
          linkIOS: data.linkIOS,
        });
        setAvalieData(data);
      } else {
        setError('Erro ao processar dados');
        console.error('Falha ao parsear CSV');
      }
    } catch (err) {
      console.error('Erro ao buscar dados:', err);
      setError('Não foi possível carregar os dados');
    } finally {
      setLoading(false);
    }
  };

  const abrirLoja = async () => {
    console.log('Tentando abrir loja...');

    if (!avalieData) {
      console.warn('Dados de avaliação não disponíveis');
      Alert.alert('Erro', 'Dados de avaliação não disponíveis');
      return;
    }

    // Seleciona a URL correta com base na plataforma
    let storeUrl = Platform.OS === 'android' 
      ? avalieData.linkAndroid 
      : avalieData.linkIOS;

    console.log('URL original da loja:', storeUrl);

    if (!storeUrl || storeUrl.trim() === '') {
      console.warn('Link da loja vazio');
      Alert.alert('Erro', 'Link da loja não disponível. O app ainda não está publicado na loja selecionada.');
      return;
    }

    // Converte para URL nativa (market:// ou itms-apps://)
    const nativeUrl = convertToNativeStoreUrl(storeUrl, Platform.OS);
    console.log('URL nativa convertida:', nativeUrl);

    try {
      // Tenta verificar se pode abrir a URL nativa
      const canOpen = await Linking.canOpenURL(nativeUrl);
      console.log('Pode abrir URL nativa?', canOpen);

      if (canOpen) {
        // Abre com esquema nativo
        await Linking.openURL(nativeUrl);
        console.log('URL nativa aberta com sucesso:', nativeUrl);
      } else {
        // Fallback: Tenta abrir a URL HTTP original
        console.log('Tentando fallback com URL HTTP:', storeUrl);
        await Linking.openURL(storeUrl);
        console.log('URL HTTP aberta com sucesso:', storeUrl);
      }
      
    } catch (err) {
      console.error('Erro ao abrir loja:', err);
      
      // Tenta fallback final com URL HTTP se ainda não tentou
      try {
        if (nativeUrl !== storeUrl) {
          console.log('Tentando último fallback com URL original:', storeUrl);
          await Linking.openURL(storeUrl);
        } else {
          throw err;
        }
      } catch (fallbackErr) {
        console.error('Fallback também falhou:', fallbackErr);
        
        let errorMessage = 'Não foi possível abrir a loja.';
        
        if (Platform.OS === 'android') {
          errorMessage += '\n\nVerifique se a Play Store está instalada no dispositivo.';
        } else {
          errorMessage += '\n\nVerifique se a App Store está acessível.';
        }

        Alert.alert('Erro ao Abrir Loja', errorMessage);
      }
    }
  };

  return {
    avalieData,
    loading,
    error,
    abrirLoja,
    refetch: fetchAvalieData,
  };
};

export default useAvalie;