import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  StatusBar,
  Animated,
  useWindowDimensions,
  Modal,
  ScrollView,
} from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { fetchVideos, Video as VideoType } from '../services/videosService';
import { format, parseISO, isValid } from 'date-fns';
// @ts-ignore
import Video from 'react-native-video';

// --- Componente Principal ---

const VideosScreen: React.FC = () => {
  const [videos, setVideos] = useState<VideoType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const scaleAnim = useRef(new Animated.Value(0.95)).current;

  const carregarVideos = useCallback(async () => {
    setRefreshing(true);
    setError(false);
    try {
      const dados = await fetchVideos();
      const sortedVideos = [...dados].sort((a, b) =>
        new Date(b.data).getTime() - new Date(a.data).getTime()
      );
      setVideos(sortedVideos);

      Animated.parallel([
        Animated.spring(fadeAnim, {
          toValue: 1,
          friction: 8,
          tension: 40,
          useNativeDriver: true,
        }),
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 8,
          tension: 40,
          useNativeDriver: true,
        })
      ]).start();
    } catch (err) {
      setError(true);
      console.error('Erro ao carregar vídeos:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [fadeAnim, scaleAnim]);

  useEffect(() => {
    carregarVideos();
  }, [carregarVideos]);

  const formatarData = (dataString: string) => {
    try {
      const data = parseISO(dataString);
      if (!isValid(data)) return dataString;
      return `Publicado em: ${format(data, 'dd/MM/yyyy')}`;
    } catch {
      return dataString;
    }
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <StatusBar backgroundColor="#0066CC" barStyle="light-content" />
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingEmoji}>🎬</Text>
          <ActivityIndicator size="large" color="#0066CC" />
          <Text style={styles.loadingText}>Carregando vídeos...</Text>
        </View>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.container}>
        <StatusBar backgroundColor="#0066CC" barStyle="light-content" />
        <View style={styles.errorContainer}>
          <Text style={styles.errorIcon}>😔</Text>
          <Text style={styles.errorText}>Oops! Não foi possível carregar os vídeos</Text>
          <Text style={styles.errorSubtext}>Verifique sua conexão e tente novamente</Text>
          <TouchableOpacity onPress={carregarVideos} style={styles.retryButton}>
            <Text style={styles.retryEmoji}>🔄</Text>
            <Text style={styles.retryText}>Tentar Novamente</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (videos.length === 0) {
    return (
      <View style={styles.container}>
        <StatusBar backgroundColor="#0066CC" barStyle="light-content" />
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyIcon}>🎥</Text>
          <Text style={styles.emptyText}>Nenhum vídeo disponível</Text>
          <Text style={styles.emptySubtext}>Novos conteúdos em breve! ✨</Text>
          <TouchableOpacity onPress={carregarVideos} style={styles.retryButton}>
            <Text style={styles.retryEmoji}>🔄</Text>
            <Text style={styles.retryText}>Recarregar</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar backgroundColor="#0066CC" barStyle="light-content" />

      <Animated.View
        style={[
          styles.animatedHeader,
          {
            opacity: fadeAnim,
            transform: [{ scale: scaleAnim }],
          },
        ]}
      >
        <LinearGradient
          colors={['#0066CC', '#0052A3']}
          style={styles.header}
        >
          <Text style={styles.headerEmoji}>🎬</Text>
          <View>
            <Text style={styles.headerTitle}>Vídeos Educativos</Text>
            <Text style={styles.headerSubtitle}>
              {videos.length} vídeo{videos.length !== 1 ? 's' : ''} disponível{videos.length !== 1 ? 's' : ''}
            </Text>
          </View>
        </LinearGradient>
      </Animated.View>

      <VideoList
        videos={videos}
        formatarData={formatarData}
        refreshing={refreshing}
        onRefresh={carregarVideos}
      />
    </View>
  );
};

// --- Componente da Lista (FlatList) ---

const VideoList: React.FC<{
  videos: VideoType[];
  formatarData: (data: string) => string;
  refreshing: boolean;
  onRefresh: () => void;
}> = ({ videos, formatarData, refreshing, onRefresh }) => {
  return (
    <FlatList
      data={videos}
      keyExtractor={(item) => item.id.toString()}
      renderItem={({ item, index }) => (
        <CardVideo
          item={item}
          index={index}
          formatarData={formatarData}
        />
      )}
      contentContainerStyle={styles.listContent}
      showsVerticalScrollIndicator={false}
      refreshing={refreshing}
      onRefresh={onRefresh}
    />
  );
};

// --- Componente de Card de Vídeo ---

const CardVideo: React.FC<{
  item: VideoType;
  index: number;
  formatarData: (data: string) => string;
}> = React.memo(({ item, index, formatarData }) => {
  const { width } = useWindowDimensions();
  const [isPlaying, setIsPlaying] = useState(false);
  const [showFullscreen, setShowFullscreen] = useState(false);
  const [paused, setPaused] = useState(true);
  const [showControls, setShowControls] = useState(true); // Inicia VISÍVEL no estado inicial
  const [showSpeedMenu, setShowSpeedMenu] = useState(false);
  const [playbackSpeed, setPlaybackSpeed] = useState(1.0);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const cardAnim = useRef(new Animated.Value(0)).current;
  const controlsOpacity = useRef(new Animated.Value(1)).current; // Inicia visível
  const speedMenuAnim = useRef(new Animated.Value(0)).current;
  const videoRef = useRef<any>(null);
  const controlsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const speedMenuTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isTablet = width >= 768;
  const videoHeight = isTablet ? 300 : 220;

  // Animação de entrada do Card
  useEffect(() => {
    Animated.spring(cardAnim, {
      toValue: 1,
      delay: index * 80,
      friction: 8,
      tension: 40,
      useNativeDriver: true,
    }).start();

    return () => {
      if (controlsTimer.current) {
        clearTimeout(controlsTimer.current);
      }
      if (speedMenuTimer.current) {
        clearTimeout(speedMenuTimer.current);
      }
    };
  }, [cardAnim, index]);

  const translateY = cardAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [30, 0],
  });

  /**
   * Mostra os controles e agenda para esconder após 2 segundos (se estiver reproduzindo)
   */
  const showControlsTemporarily = useCallback(() => {
    // Limpa timer anterior
    if (controlsTimer.current) {
      clearTimeout(controlsTimer.current);
    }

    // Mostra os controles
    setShowControls(true);
    Animated.timing(controlsOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    // Agenda para esconder após 2 segundos (apenas se estiver tocando e não pausado)
    if (!paused) {
      controlsTimer.current = setTimeout(() => {
        Animated.timing(controlsOpacity, {
          toValue: 0,
          duration: 300,
          useNativeDriver: true,
        }).start(() => setShowControls(false));
      }, 2000);
    }
  }, [paused, controlsOpacity]);

  /**
   * Alterna Play/Pause
   */
  const handlePlayPause = useCallback(() => {
    const newPausedState = !paused;
    setPaused(newPausedState);

    // Define que o vídeo foi iniciado
    if (!isPlaying) {
      setIsPlaying(true);
    }

    if (!newPausedState) {
      // Iniciou reprodução: esconde controles e agenda para aparecer/desaparecer
      setShowControls(false);
      Animated.timing(controlsOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
      
      // Limpa qualquer timer existente
      if (controlsTimer.current) {
        clearTimeout(controlsTimer.current);
      }
    } else {
      // Pausou: mantém controles visíveis
      if (controlsTimer.current) {
        clearTimeout(controlsTimer.current);
      }
      setShowControls(true);
      Animated.timing(controlsOpacity, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true,
      }).start();
    }
  }, [paused, isPlaying, controlsOpacity]);

  /**
   * Toque na tela do vídeo:
   * - Se estiver reproduzindo: Mostra controles temporariamente
   * - Se não estiver reproduzindo ou pausado: Play/Pause
   */
  const handleVideoPress = useCallback(() => {
    if (isPlaying && !paused) {
      // Durante reprodução: sempre mostra controles e reinicia timer
      showControlsTemporarily();
    } else {
      // Estado inicial ou pausado: executa play/pause
      handlePlayPause();
    }
  }, [isPlaying, paused, showControlsTemporarily, handlePlayPause]);

  const handleFullscreen = useCallback(() => {
    setShowFullscreen(true);
    setPaused(false);
    showControlsTemporarily();
  }, [showControlsTemporarily]);

  const closeFullscreen = useCallback(() => {
    setShowFullscreen(false);
    setPaused(true);
    setIsPlaying(false);
  }, []);

  const toggleSpeedMenu = useCallback(() => {
    const newValue = !showSpeedMenu;
    setShowSpeedMenu(newValue);

    Animated.spring(speedMenuAnim, {
      toValue: newValue ? 1 : 0,
      friction: 8,
      tension: 40,
      useNativeDriver: true,
    }).start();

    showControlsTemporarily();

    if (newValue) {
      if (speedMenuTimer.current) {
        clearTimeout(speedMenuTimer.current);
      }
      speedMenuTimer.current = setTimeout(() => {
        setShowSpeedMenu(false);
        Animated.spring(speedMenuAnim, {
          toValue: 0,
          friction: 8,
          tension: 40,
          useNativeDriver: true,
        }).start();
      }, 3000);
    } else if (speedMenuTimer.current) {
      clearTimeout(speedMenuTimer.current);
    }
  }, [showSpeedMenu, speedMenuAnim, showControlsTemporarily]);

  const selectSpeed = useCallback((speed: number) => {
    setPlaybackSpeed(speed);
    setShowSpeedMenu(false);
    Animated.spring(speedMenuAnim, {
      toValue: 0,
      friction: 8,
      tension: 40,
      useNativeDriver: true,
    }).start();

    if (speedMenuTimer.current) {
      clearTimeout(speedMenuTimer.current);
    }

    showControlsTemporarily();
  }, [speedMenuAnim, showControlsTemporarily]);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const onProgress = useCallback((data: any) => {
    setCurrentTime(data.currentTime);
  }, []);

  const onLoad = useCallback((data: any) => {
    setDuration(data.duration);
  }, []);

  const speedMenuTranslateY = speedMenuAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [100, 0],
  });

  return (
    <>
      <Animated.View
        style={[
          styles.cardWrapper,
          {
            opacity: cardAnim,
            transform: [{ translateY }],
          },
        ]}
      >
        <View style={styles.card}>
          <View style={[styles.previewContainer, { height: videoHeight }]}>
            <Video
              ref={videoRef}
              source={{ uri: item.videoUrl }}
              style={styles.videoPreview}
              paused={paused}
              resizeMode="cover"
              muted={false}
              rate={playbackSpeed}
              onProgress={onProgress}
              onLoad={onLoad}
              onError={(error: any) => console.error('Video Error:', error)}
            />

            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={handleVideoPress}
            >
              {/* Estado Inicial - Mostra botão Play e todos os controles sobre o preview do vídeo */}
              {!isPlaying && (
                <View style={styles.initialStateOverlay}>
                  <LinearGradient
                    colors={['transparent', 'rgba(0, 0, 0, 0.85)']}
                    style={styles.controlsGradient}
                  >
                    <TouchableOpacity
                      style={styles.centerPlayButton}
                      onPress={handlePlayPause}
                      activeOpacity={0.8}
                    >
                      <View style={styles.playButtonCircle}>
                        <View style={styles.playIcon} />
                      </View>
                    </TouchableOpacity>

                    <View style={styles.bottomControls}>
                      <View style={styles.timeContainer}>
                        <Text style={styles.timeText}>
                          0:00 / {duration > 0 ? formatTime(duration) : '0:00'}
                        </Text>
                      </View>

                      <View style={styles.rightControls}>
                        <TouchableOpacity
                          style={styles.controlIconButton}
                          onPress={handleFullscreen}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.fullscreenIcon}>⛶</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </LinearGradient>
                </View>
              )}

              {/* Overlay de Controles - Aparece durante reprodução quando showControls é true */}
              {showControls && isPlaying && (
                <Animated.View
                  style={[
                    styles.controlsOverlay,
                    { opacity: controlsOpacity }
                  ]}
                >
                  <LinearGradient
                    colors={['transparent', 'rgba(0, 0, 0, 0.85)']}
                    style={styles.controlsGradient}
                  >
                    {/* Botão Play/Pause Central */}
                    {paused ? (
                      <TouchableOpacity
                        style={styles.centerPlayButton}
                        onPress={handlePlayPause}
                        activeOpacity={0.8}
                      >
                        <View style={styles.playButtonCircle}>
                          <View style={styles.playIcon} />
                        </View>
                      </TouchableOpacity>
                    ) : (
                      <TouchableOpacity
                        style={styles.centerPauseButton}
                        onPress={handlePlayPause}
                        activeOpacity={0.8}
                      >
                        <View style={styles.pauseButtonCircle}>
                          <View style={styles.pauseIconLeft} />
                          <View style={styles.pauseIconRight} />
                        </View>
                      </TouchableOpacity>
                    )}

                    <View style={styles.bottomControls}>
                      <View style={styles.timeContainer}>
                        <Text style={styles.timeText}>
                          {formatTime(currentTime)} / {formatTime(duration)}
                        </Text>
                      </View>

                      <View style={styles.rightControls}>
                        {/* Menu de Velocidade */}
                        <View style={styles.speedControlContainer}>
                          {showSpeedMenu && (
                            <Animated.View
                              style={[
                                styles.speedMenu,
                                {
                                  opacity: speedMenuAnim,
                                  transform: [{ translateY: speedMenuTranslateY }]
                                }
                              ]}
                            >
                              <ScrollView
                                style={styles.speedMenuScroll}
                                showsVerticalScrollIndicator={true}
                                nestedScrollEnabled={true}
                                bounces={false}
                              >
                                {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => (
                                  <TouchableOpacity
                                    key={speed}
                                    style={[
                                      styles.speedOption,
                                      playbackSpeed === speed && styles.speedOptionActive
                                    ]}
                                    onPress={() => selectSpeed(speed)}
                                  >
                                    <Text style={[
                                      styles.speedOptionText,
                                      playbackSpeed === speed && styles.speedOptionTextActive
                                    ]}>
                                      {speed}x
                                    </Text>
                                  </TouchableOpacity>
                                ))}
                              </ScrollView>
                            </Animated.View>
                          )}

                          <TouchableOpacity
                            style={styles.controlIconButton}
                            onPress={toggleSpeedMenu}
                            activeOpacity={0.8}
                          >
                            <Text style={styles.speedometerIcon}>⚙️</Text>
                          </TouchableOpacity>
                        </View>

                        {/* Botão Fullscreen */}
                        <TouchableOpacity
                          style={styles.controlIconButton}
                          onPress={handleFullscreen}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.fullscreenIcon}>⛶</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </LinearGradient>
                </Animated.View>
              )}
            </TouchableOpacity>
          </View>

          <View style={styles.cardContent}>
            <View style={styles.cardHeader}>
              <View style={styles.platformBadge}>
                <Text style={styles.platformEmoji}>🎥</Text>
                <Text style={styles.platformText}>Vídeo</Text>
              </View>
              <View style={styles.dateContainer}>
                <Text style={styles.dateText}>{formatarData(item.data)}</Text>
              </View>
            </View>
            <Text style={styles.cardTitle}>{item.titulo}</Text>
            <Text style={styles.cardDescription}>{item.descricao}</Text>
          </View>
        </View>
      </Animated.View>

      <Modal
        visible={showFullscreen}
        transparent={true}
        onRequestClose={closeFullscreen}
        animationType="fade"
      >
        <View style={styles.fullscreenContainer}>
          <StatusBar hidden />
          <Video
            ref={videoRef}
            source={{ uri: item.videoUrl }}
            style={styles.fullscreenVideo}
            paused={paused}
            resizeMode="contain"
            controls={false} // Desativamos os controles nativos
            muted={false}
            rate={playbackSpeed}
            onProgress={onProgress}
            onLoad={onLoad}
            onError={(error: any) => console.error('Video Error:', error)}
          />

          <TouchableOpacity
            style={StyleSheet.absoluteFill}
            activeOpacity={1}
            onPress={handleVideoPress}
          >
            {showControls && (
              <Animated.View
                style={[
                  styles.controlsOverlay,
                  { opacity: controlsOpacity }
                ]}
              >
                <LinearGradient
                  colors={['rgba(0, 0, 0, 0.5)', 'transparent', 'rgba(0, 0, 0, 0.85)']}
                  style={styles.fullscreenControlsGradient}
                >
                  <View style={styles.fullscreenTopControls}>
                    <TouchableOpacity
                      style={styles.fullscreenCloseButton}
                      onPress={closeFullscreen}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.fullscreenCloseIcon}>✕</Text>
                    </TouchableOpacity>
                  </View>

                  {paused ? (
                    <TouchableOpacity
                      style={styles.centerPlayButton}
                      onPress={handlePlayPause}
                      activeOpacity={0.8}
                    >
                      <View style={styles.playButtonCircle}>
                        <View style={styles.playIcon} />
                      </View>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.centerPauseButton}
                      onPress={handlePlayPause}
                      activeOpacity={0.8}
                    >
                      <View style={styles.pauseButtonCircle}>
                        <View style={styles.pauseIconLeft} />
                        <View style={styles.pauseIconRight} />
                      </View>
                    </TouchableOpacity>
                  )}

                  <View style={styles.bottomControls}>
                    <View style={styles.timeContainer}>
                      <Text style={styles.timeText}>
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </Text>
                    </View>

                    <View style={styles.rightControls}>
                      <View style={styles.speedControlContainer}>
                        {showSpeedMenu && (
                          <Animated.View
                            style={[
                              styles.speedMenu,
                              {
                                opacity: speedMenuAnim,
                                transform: [{ translateY: speedMenuTranslateY }]
                              }
                            ]}
                          >
                            <ScrollView
                              style={styles.speedMenuScroll}
                              showsVerticalScrollIndicator={true}
                              nestedScrollEnabled={true}
                              bounces={false}
                            >
                              {[0.5, 0.75, 1.0, 1.25, 1.5, 2.0].map((speed) => (
                                <TouchableOpacity
                                  key={speed}
                                  style={[
                                    styles.speedOption,
                                    playbackSpeed === speed && styles.speedOptionActive
                                  ]}
                                  onPress={() => selectSpeed(speed)}
                                >
                                  <Text style={[
                                    styles.speedOptionText,
                                    playbackSpeed === speed && styles.speedOptionTextActive
                                  ]}>
                                    {speed}x
                                  </Text>
                                </TouchableOpacity>
                              ))}
                            </ScrollView>
                          </Animated.View>
                        )}

                        <TouchableOpacity
                          style={styles.controlIconButton}
                          onPress={toggleSpeedMenu}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.speedometerIcon}>⚙️</Text>
                        </TouchableOpacity>
                      </View>

                      <TouchableOpacity
                        style={styles.controlIconButton}
                        onPress={closeFullscreen}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.fullscreenIcon}>⛶</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </LinearGradient>
              </Animated.View>
            )}
          </TouchableOpacity>
        </View>
      </Modal>
    </>
  );
});

// --- Estilos ---

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F0F4F8',
  },
  animatedHeader: {
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 40,
    paddingBottom: 20,
    paddingHorizontal: 20,
  },
  headerEmoji: {
    fontSize: 36,
    marginRight: 15,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#E0E0E0',
  },
  listContent: {
    padding: 16,
  },
  cardWrapper: {
    marginBottom: 20,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 6,
    elevation: 4,
  },
  previewContainer: {
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  videoPreview: {
    ...StyleSheet.absoluteFillObject,
  },
  initialStateOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  controlsOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  controlsGradient: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  centerPlayButton: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -30 }, { translateY: -30 }],
  },
  playButtonCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playIcon: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderTopWidth: 12,
    borderBottomWidth: 12,
    borderLeftWidth: 20,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: '#FFFFFF',
    marginLeft: 4,
  },
  centerPauseButton: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -30 }, { translateY: -30 }],
  },
  pauseButtonCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  pauseIconLeft: {
    width: 6,
    height: 20,
    backgroundColor: '#FFFFFF',
    marginRight: 4,
  },
  pauseIconRight: {
    width: 6,
    height: 20,
    backgroundColor: '#FFFFFF',
    marginLeft: 4,
  },
  bottomControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  timeContainer: {
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  timeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  rightControls: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  controlIconButton: {
    padding: 8,
  },
  fullscreenIcon: {
    fontSize: 20,
    color: '#FFFFFF',
  },
  speedControlContainer: {
    position: 'relative',
  },
  speedometerIcon: {
    fontSize: 22,
    color: '#FFFFFF',
  },
  speedMenu: {
    position: 'absolute',
    bottom: 40,
    right: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    borderRadius: 8,
    width: 80,
    maxHeight: 150,
  },
  speedMenuScroll: {
    flex: 1,
  },
  speedOption: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  speedOptionActive: {
    backgroundColor: '#0066CC',
  },
  speedOptionText: {
    color: '#FFFFFF',
    fontSize: 14,
  },
  speedOptionTextActive: {
    fontWeight: 'bold',
  },
  cardContent: {
    padding: 16,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E6F0FF',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  platformEmoji: {
    fontSize: 14,
    marginRight: 6,
  },
  platformText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0066CC',
  },
  dateContainer: {
    backgroundColor: '#F0F4F8',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  dateText: {
    fontSize: 12,
    color: '#555',
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 6,
  },
  cardDescription: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F0F4F8',
  },
  loadingEmoji: {
    fontSize: 48,
    marginBottom: 16,
  },
  loadingText: {
    fontSize: 18,
    color: '#555',
    marginTop: 12,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#F0F4F8',
  },
  errorIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  errorText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#D32F2F',
    textAlign: 'center',
  },
  errorSubtext: {
    fontSize: 16,
    color: '#555',
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 24,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0066CC',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 25,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 5,
  },
  retryEmoji: {
    fontSize: 18,
    marginRight: 10,
  },
  retryText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#F0F4F8',
  },
  emptyIcon: {
    fontSize: 48,
    marginBottom: 16,
  },
  emptyText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#555',
  },
  emptySubtext: {
    fontSize: 16,
    color: '#777',
    marginTop: 8,
    marginBottom: 24,
  },
  fullscreenContainer: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullscreenVideo: {
    ...StyleSheet.absoluteFillObject,
  },
  fullscreenControlsGradient: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'space-between',
  },
  fullscreenTopControls: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: 16,
  },
  fullscreenCloseButton: {
    padding: 8,
  },
  fullscreenCloseIcon: {
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
});

export default VideosScreen;
