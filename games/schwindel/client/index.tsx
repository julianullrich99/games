import { lazy } from 'react';
import '@fontsource/bebas-neue/latin-400.css';
import '@fontsource/special-elite/latin-400.css';
import type { ClientGame } from '@games/shared';
import type { SwAction, SwConfig, SwView } from '../shared/types';
import { messages } from './messages';

const game: ClientGame<SwView, SwAction, SwConfig> = {
  id: 'schwindel',
  messages,
  Game: lazy(() => import('./Game')),
  Tv: lazy(() => import('./Tv')),
  Settings: lazy(() => import('./Settings')),
  SettingsSummary: lazy(() => import('./Settings').then(m => ({ default: m.SettingsSummary }))),
  ownResult: true,
  ownTop: true,
};

export default game;
