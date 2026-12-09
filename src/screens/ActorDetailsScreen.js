import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, FlatList, TouchableOpacity, ActivityIndicator, Alert } from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { MaterialIcons } from '@expo/vector-icons';
import { getActorDetails, getActorMovies } from '../api/tmdbApi';

const ActorDetailsScreen = () => {
  const route = useRoute();
  const navigation = useNavigation();
  const { actor } = route.params;
  
  const [actorDetails, setActorDetails] = useState(null);
  const [movies, setMovies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    loadActorDetails();
    loadActorMovies();
  }, []);

  const loadActorDetails = async () => {
    try {
      const details = await getActorDetails(actor.id);
      setActorDetails(details);
    } catch (error) {
      console.error('Error al cargar detalles del actor:', error);
    }
  };

  const loadActorMovies = async (pageNum = 1) => {
    try {
      setLoading(true);
      const result = await getActorMovies(actor.id, pageNum);
      
      if (pageNum === 1) {
        setMovies(result.results);
      } else {
        setMovies(prevMovies => [...prevMovies, ...result.results]);
      }
      
      setPage(result.page);
      setTotalPages(result.total_pages);
    } catch (error) {
      console.error('Error al cargar películas del actor:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleLoadMore = () => {
    if (page < totalPages && !loading) {
      loadActorMovies(page + 1);
    }
  };

  const renderMovieItem = ({ item }) => {
    return (
      <TouchableOpacity 
        style={styles.movieItem}
        onPress={() => {
          console.log('Navegando a MovieDetails con película:', item.name, item.id);
          try {
            // Navegación alternativa con timeout para evitar problemas de renderizado
            setTimeout(() => {
              // Navegación a nivel de raíz con reseteo completo si es necesario
              navigation.reset({
                index: 0,
                routes: [
                  { name: 'Tabs' },
                  { 
                    name: 'MovieDetails', 
                    params: { item }
                  }
                ],
              });
            }, 100);
          } catch (error) {
            console.error('Error al navegar:', error);
            // Intento alternativo de navegación
            Alert.alert(
              'Error de Navegación',
              'No se pudo navegar a los detalles de la película. Por favor, intenta de nuevo.'
            );
          }
        }}
      >
        <Image 
          source={{ uri: item.background_image }} 
          style={styles.movieImage}
        />
        <View style={styles.movieInfo}>
          <Text style={styles.movieTitle} numberOfLines={2}>{item.name}</Text>
          <Text style={styles.character} numberOfLines={2}>
            {item.character ? `como ${item.character}` : 'Participación'}
          </Text>
          <View style={styles.movieMetadata}>
            <Text style={styles.movieYear}>
              {item.released ? new Date(item.released).getFullYear() : 'N/A'}
            </Text>
            {item.rating && (
              <View style={styles.ratingContainer}>
                <MaterialIcons name="star" size={16} color="#FFD700" />
                <Text style={styles.ratingText}>{item.rating.toFixed(1)}</Text>
              </View>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderFooter = () => {
    if (!loading) return null;
    return (
      <View style={styles.loaderContainer}>
        <ActivityIndicator size="large" color="#E50914" />
      </View>
    );
  };

  const getGenderText = (gender) => {
    switch (gender) {
      case 1: return 'Mujer';
      case 2: return 'Hombre';
      default: return 'No especificado';
    }
  };

  const calculateAge = (birthdate, deathdate = null) => {
    if (!birthdate) return 'Desconocida';
    
    const birth = new Date(birthdate);
    const end = deathdate ? new Date(deathdate) : new Date();
    
    let age = end.getFullYear() - birth.getFullYear();
    const m = end.getMonth() - birth.getMonth();
    
    if (m < 0 || (m === 0 && end.getDate() < birth.getDate())) {
      age--;
    }
    
    return age;
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Desconocida';
    
    const date = new Date(dateString);
    return date.toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Image 
          source={{ 
            uri: actorDetails?.profile_path 
              ? `https://image.tmdb.org/t/p/w780${actorDetails.profile_path}`
              : actor.profile_path 
                ? `https://image.tmdb.org/t/p/w780${actor.profile_path}`
                : 'https://via.placeholder.com/300x450/222222/FFFFFF?text=No+Image'
          }} 
          style={styles.profileImage}
        />
        <View style={styles.headerInfo}>
          <Text style={styles.actorName}>{actor.name}</Text>
          
          {actorDetails && (
            <>
              <Text style={styles.infoText}>
                {getGenderText(actorDetails.gender)}
              </Text>
              
              <Text style={styles.infoText}>
                Edad: {calculateAge(actorDetails.birthday, actorDetails.deathday)}
              </Text>
              
              {actorDetails.place_of_birth && (
                <Text style={styles.infoText}>
                  Lugar de nacimiento: {actorDetails.place_of_birth}
                </Text>
              )}
              
              {actorDetails.birthday && (
                <Text style={styles.infoText}>
                  Fecha de nacimiento: {formatDate(actorDetails.birthday)}
                </Text>
              )}
              
              {actorDetails.deathday && (
                <Text style={styles.infoText}>
                  Fecha de fallecimiento: {formatDate(actorDetails.deathday)}
                </Text>
              )}
            </>
          )}
        </View>
      </View>
      
      {actorDetails?.biography && (
        <View style={styles.biographyContainer}>
          <Text style={styles.sectionTitle}>BIOGRAFÍA</Text>
          <Text style={styles.biography}>
            {actorDetails.biography || 'No hay biografía disponible.'}
          </Text>
        </View>
      )}
      
      <Text style={styles.filmographyTitle}>FILMOGRAFÍA</Text>
      
      <FlatList
        data={movies}
        renderItem={renderMovieItem}
        keyExtractor={(item, index) => `movie-${item.id}-${index}`}
        contentContainerStyle={styles.moviesList}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.5}
        ListFooterComponent={renderFooter}
        ListEmptyComponent={
          !loading && (
            <Text style={styles.emptyText}>
              No se encontraron películas para este actor.
            </Text>
          )
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  header: {
    flexDirection: 'row',
    padding: 16,
    backgroundColor: '#111',
  },
  profileImage: {
    width: 120,
    height: 180,
    borderRadius: 8,
  },
  headerInfo: {
    flex: 1,
    marginLeft: 16,
    justifyContent: 'center',
  },
  actorName: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  infoText: {
    color: '#ccc',
    fontSize: 14,
    marginBottom: 4,
  },
  biographyContainer: {
    padding: 16,
    backgroundColor: '#111',
    marginTop: 8,
  },
  sectionTitle: {
    color: '#666',
    fontSize: 14,
    marginBottom: 8,
  },
  biography: {
    color: '#fff',
    fontSize: 14,
    lineHeight: 20,
  },
  filmographyTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    padding: 16,
    paddingBottom: 8,
  },
  moviesList: {
    padding: 8,
  },
  movieItem: {
    flexDirection: 'row',
    marginBottom: 16,
    backgroundColor: '#111',
    borderRadius: 8,
    overflow: 'hidden',
  },
  movieImage: {
    width: 80,
    height: 120,
  },
  movieInfo: {
    flex: 1,
    padding: 12,
  },
  movieTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  character: {
    color: '#999',
    fontSize: 14,
    fontStyle: 'italic',
    marginBottom: 8,
  },
  movieMetadata: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  movieYear: {
    color: '#999',
    fontSize: 14,
    marginRight: 16,
  },
  ratingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  ratingText: {
    color: '#FFD700',
    fontSize: 14,
    marginLeft: 4,
  },
  loaderContainer: {
    paddingVertical: 20,
  },
  emptyText: {
    color: '#999',
    fontSize: 16,
    textAlign: 'center',
    padding: 20,
  },
});

export default ActorDetailsScreen; 