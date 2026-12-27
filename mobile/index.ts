import '@expo/metro-runtime';
import { registerRootComponent } from 'expo';
import { createElement } from 'react';

import { App } from './src/App';
import { createAppServices } from './src/services';

const services = createAppServices();

registerRootComponent(() => createElement(App, { services }));
