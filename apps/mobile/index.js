/**
 * @format
 */

import 'react-native-get-random-values';
import { AppRegistry } from 'react-native';
import App from './App';
import { initSentry } from './src/lib/sentry';
import { registerEmailTask } from './src/features/email';
import { registerSmsTask } from './src/features/sms';
import { name as appName } from './app.json';

initSentry();

// Before the app: a bank SMS or a Gmail notification can start JavaScript with no screen.
registerSmsTask();
registerEmailTask();
AppRegistry.registerComponent(appName, () => App);
