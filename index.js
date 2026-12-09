// Debe ser el primer import: fija el instante "cero" del que cuelgan todas
// las marcas de tiempo del arranque (ver src/utils/startupTiming.js).
import './src/utils/startupTiming';
import 'react-native-gesture-handler';
import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
