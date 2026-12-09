import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, KeyboardAvoidingView, Platform, Alert, StatusBar } from 'react-native';
import { TextInput, Button, Text } from 'react-native-paper';
import { createUserWithEmailAndPassword, updateProfile, EmailAuthProvider, linkWithCredential } from 'firebase/auth';
import { doc, setDoc, serverTimestamp, getDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../../config/firebase';
import { handleLogin } from '../../services/storageService';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSystemTranslation, useForceSpanishTranslation } from '../../i18n/useTranslation';

const RegisterScreen = ({ navigation, route }) => {
  // ✅ Usando detección automática del idioma del sistema
  const { t, systemLanguage } = useSystemTranslation();
  
  // Verificar si estamos linkeando un usuario anónimo
  const isLinkingAnonymousParam = route?.params?.isLinkingAnonymous || false;
  const [isLinkingAnonymous, setIsLinkingAnonymous] = useState(isLinkingAnonymousParam);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [isNavigating, setIsNavigating] = useState(false);
  const navigationTimeoutRef = useRef(null);

  // Detectar automáticamente si hay datos de invitado para linkear
  useEffect(() => {
    const detectGuestData = async () => {
      try {
        // Si ya se estableció desde parámetros, no sobrescribir
        if (isLinkingAnonymousParam) {
          console.log('[REGISTER] Ya está marcado como linking desde parámetros');
          return;
        }
        
        // Verificar si hay usuario anónimo actual
        const currentUser = auth.currentUser;
        if (!currentUser || !currentUser.isAnonymous) {
          console.log('[REGISTER] No hay usuario anónimo activo');
          return;
        }
        
        // Verificar si hay datos de invitado en AsyncStorage
        const isGuestStr = await AsyncStorage.getItem('isGuestUser');
        const isGuest = isGuestStr ? JSON.parse(isGuestStr) : false;
        
        if (isGuest) {
          console.log('[REGISTER] Datos de invitado detectados automáticamente, habilitando linking');
          setIsLinkingAnonymous(true);
        }
        
      } catch (error) {
        console.error('[REGISTER] Error detectando datos de invitado:', error);
      }
    };
    
    detectGuestData();
    setError('');
    
    // Limpieza de timeouts pendientes
    return () => {
      if (navigationTimeoutRef.current) {
        clearTimeout(navigationTimeoutRef.current);
      }
    };
  }, []);

  const handleLinkAnonymousUser = async () => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser || !currentUser.isAnonymous) {
        throw new Error('No anonymous user found');
      }

      console.log('Linking anonymous user:', currentUser.uid);
      
      // Crear credencial de email/password
      const credential = EmailAuthProvider.credential(email, password);
      
      // Linkear el usuario anónimo con las credenciales
      const linkedUser = await linkWithCredential(currentUser, credential);
      console.log('User linked successfully:', linkedUser.user.uid);
      
      // Actualizar el perfil con el nombre de usuario
      await updateProfile(linkedUser.user, { displayName: username });
      
      // Actualizar el documento existente en Firestore en lugar de crear uno nuevo
      const userDocRef = doc(db, 'users', linkedUser.user.uid);
      const userDoc = await getDoc(userDocRef);
      
      if (userDoc.exists()) {
        // El usuario ya tiene datos, solo actualizamos los campos necesarios
        await updateDoc(userDocRef, {
          username: username,
          displayName: username,
          name: username,
          email: linkedUser.user.email,
          emailVerified: true,
          lastUpdated: serverTimestamp(),
          // Mantener todos los datos existentes (watchedMovies, readBooks, etc.)
        });
        console.log('Anonymous user data preserved and updated');
      } else {
        // Fallback: crear documento si no existe (aunque no debería pasar)
        await setDoc(userDocRef, {
          username: username,
          displayName: username,
          name: username,
          email: linkedUser.user.email,
          emailVerified: true,
          createdAt: serverTimestamp(),
          lastUpdated: serverTimestamp(),
          friends: [],
          watchedMovies: [],
          watchedTVShows: [],
          readBooks: [],
          playedGames: [],
          listenedMusic: [],
          preferences: {
            favoriteCategories: [],
            mainCategory: null,
            theme: 'dark',
            language: systemLanguage
          }
        });
      }
      
      return linkedUser.user;
    } catch (error) {
      console.error('Error linking anonymous user:', error);
      throw error;
    }
  };

  const handleRegister = async () => {
    // Validación de campos
    if (!email || !password || !confirmPassword || !username) {
      setError(t('auth.fillAllFields'));
      return;
    }

    if (password !== confirmPassword) {
      setError(t('auth.passwordsDontMatch'));
      return;
    }

    if (password.length < 6) {
      setError(t('auth.passwordTooShort'));
      return;
    }

    setLoading(true);
    setError('');

    try {
      let user;
      
      if (isLinkingAnonymous) {
        // Linkear usuario anónimo existente
        console.log('Linking anonymous user with credentials');
        user = await handleLinkAnonymousUser();
        
        // 🔥 NUEVO: Marcar que este dispositivo ya tuvo una cuenta normal
        await AsyncStorage.setItem('hasNormalAccountHistory', 'true');
        console.log('[REGISTER] Marcado como dispositivo con historial de cuenta normal (linkeo)');
      } else {
        // Crear nuevo usuario
        console.log('Creating new user');
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        user = userCredential.user;
        
        // 🔥 NUEVO: Marcar que este dispositivo ya tuvo una cuenta normal
        await AsyncStorage.setItem('hasNormalAccountHistory', 'true');
        console.log('[REGISTER] Marcado como dispositivo con historial de cuenta normal (nuevo usuario)');
        
        // Actualizar el nombre de usuario en el perfil
        await updateProfile(user, { displayName: username });

        // 🔥 Crear preferencias usando el idioma detectado del sistema
        const newUserPreferences = {
          favoriteCategories: [],
          mainCategory: null,
          theme: 'dark',
          language: systemLanguage // ✅ USAR IDIOMA DETECTADO DEL SISTEMA
        };
        
        console.log(`[REGISTER] Creando usuario con idioma detectado: ${systemLanguage}`);
        
        await setDoc(doc(db, 'users', user.uid), {
          username: username,
          displayName: username, // Agregar displayName para consistencia
          name: username, // Agregar name como respaldo
          email: user.email,
          emailVerified: true,
          createdAt: serverTimestamp(),
          lastUpdated: serverTimestamp(),
          friends: [],
          watchedMovies: [],
          watchedTVShows: [],
          readBooks: [],
          playedGames: [],
          listenedMusic: [],
          preferences: newUserPreferences
        });
        
        // Guardar las preferencias con idioma detectado localmente
        await AsyncStorage.setItem('userPreferences', JSON.stringify(newUserPreferences));
        console.log('[REGISTER] Preferencias de usuario nuevo guardadas localmente con idioma:', systemLanguage);
      }

      // Si estamos linkeando un usuario anónimo, actualizar el estado para que ya no sea invitado
      if (isLinkingAnonymous) {
        await AsyncStorage.setItem('isGuestUser', JSON.stringify(false));
        // 🔥 NUEVO: Limpiar deviceGuestUID para que no se reutilice un usuario ya convertido
        await AsyncStorage.removeItem('deviceGuestUID');
        console.log('Guest user status updated to false after linking and deviceGuestUID cleared');
      }

      // Iniciar sesión con el nuevo usuario
      const success = await handleLogin(user.uid, false); // false porque ya no es invitado
      
      if (!success) {
        Alert.alert(
          t('auth.accountCreated'),
          t('auth.accountCreatedWarning'),
          [{ text: t('common.accept') }]
        );
      } else {
        Alert.alert(
          t('auth.welcomeToTrackly'),
          t('auth.accountCreatedSuccess'),
          [{ 
            text: t('auth.great'), 
            onPress: () => {
              // Navegar al HomeScreen después de cerrar el popup
              navigation.reset({
                index: 0,
                routes: [{ name: 'Home' }],
              });
            }
          }],
          { 
            cancelable: false,
            onDismiss: () => {
              // Navegar al HomeScreen si se cierra el popup sin presionar el botón
              navigation.reset({
                index: 0,
                routes: [{ name: 'Home' }],
              });
            }
          }
        );
        
        // Navegación automática después de 5 segundos como respaldo
        setTimeout(() => {
          if (navigation.getState().routes[navigation.getState().index].name === 'Register') {
            navigation.reset({
              index: 0,
              routes: [{ name: 'Home' }],
            });
          }
        }, 5000);
      }
    } catch (err) {
      console.error("Error en registro:", err);
      
      // Mensajes de error más amigables
      if (err.code === 'auth/email-already-in-use') {
        setError(t('auth.emailExists'));
      } else if (err.code === 'auth/invalid-email') {
        setError(t('auth.invalidEmail'));
      } else if (err.code === 'auth/weak-password') {
        setError(t('auth.weakPassword'));
      } else if (err.code === 'auth/credential-already-in-use') {
        setError('Esta dirección de email ya está siendo utilizada por otra cuenta.');
      } else if (err.code === 'auth/provider-already-linked') {
        setError('Ya tienes credenciales vinculadas a esta cuenta.');
      } else {
        setError(isLinkingAnonymous ? 'Error al vincular la cuenta. Inténtalo de nuevo.' : t('auth.registerError'));
      }
    } finally {
      setLoading(false);
    }
  };

  const clearErrorOnChange = () => {
    if (error) setError('');
  };
  
  const handleNavigateToLogin = () => {
    if (isNavigating || loading) return; // Evitar navegaciones múltiples
    
    setIsNavigating(true);
    setError('');

    // Usar un timeout para prevenir navegaciones rápidas múltiples
    navigationTimeoutRef.current = setTimeout(() => {
      navigation.replace('Login');
      // Restaurar el estado después de un tiempo para permitir futuras navegaciones
      setTimeout(() => {
        setIsNavigating(false);
      }, 1000);
    }, 300);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      <View style={styles.content}>
        <Text style={styles.title}>
          {t('auth.createAccount')}
        </Text>
        <Text style={styles.explanationText}>
          {isLinkingAnonymous 
            ? t('auth.createAccountExplanation')
            : t('auth.createAccountNormalExplanation')
          }
        </Text>
        <TextInput
          label={t('auth.username')}
          value={username}
          onChangeText={(text) => {
            setUsername(text);
            clearErrorOnChange();
          }}
          style={styles.input}
          theme={{ colors: { text: 'white', placeholder: 'lightgray', primary: '#E74C3C', underlineColor: '#E74C3C' } }}
          textColor="white"
          placeholderTextColor="lightgray"
        />
        <TextInput
          label={t('auth.email')}
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            clearErrorOnChange();
          }}
          style={styles.input}
          keyboardType="email-address"
          autoCapitalize="none"
          theme={{ colors: { text: 'white', placeholder: 'lightgray', primary: '#E74C3C', underlineColor: '#E74C3C' } }}
          textColor="white"
          placeholderTextColor="lightgray"
        />
        <TextInput
          label={t('auth.password')}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            clearErrorOnChange();
          }}
          secureTextEntry
          style={styles.input}
          theme={{ colors: { text: 'white', placeholder: 'lightgray', primary: '#E74C3C', underlineColor: '#E74C3C' } }}
          textColor="white"
          placeholderTextColor="lightgray"
        />
        <TextInput
          label={t('auth.confirmPassword')}
          value={confirmPassword}
          onChangeText={(text) => {
            setConfirmPassword(text);
            clearErrorOnChange();
          }}
          secureTextEntry
          style={styles.input}
          theme={{ colors: { text: 'white', placeholder: 'lightgray', primary: '#E74C3C', underlineColor: '#E74C3C' } }}
          textColor="white"
          placeholderTextColor="lightgray"
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Button
          mode="contained"
          onPress={handleRegister}
          loading={loading}
          disabled={loading || isNavigating}
          style={styles.button}
          buttonColor="#E74C3C"
        >
          {t('auth.register')}
        </Button>
        
        <Button
          mode="text"
          onPress={handleNavigateToLogin}
          style={styles.button}
          textColor="#E74C3C"
          disabled={loading || isNavigating}
        >
          {t('auth.alreadyHaveAccount')}
        </Button>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    paddingTop: Platform.OS === 'ios' ? 40 : 20,
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 20,
  },
  explanationText: {
    fontSize: 14,
    color: '#BBB',
    textAlign: 'center',
    marginBottom: 30,
    paddingHorizontal: 20,
    lineHeight: 20,
  },
  input: {
    marginBottom: 16,
    backgroundColor: '#1a1a1a',
  },
  button: {
    marginTop: 8,
  },
  error: {
    color: 'red',
    textAlign: 'center',
    marginBottom: 16,
  },
});

export default RegisterScreen; 