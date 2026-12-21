import { lazy } from 'react';
import '@fontsource/permanent-marker/latin-400.css';
import type { ClientGame } from '@games/shared';
import type { SpruchAction, SpruchConfig, SpruchView } from '../shared/types';
import { messages } from './messages';

const game: ClientGame<SpruchView, SpruchAction, SpruchConfig> = {
  id: 'spruchreif',
  messages,
  Game: lazy(() => import('./Game')),
  Tv: lazy(() => import('./Tv')),
  Settings: lazy(() => import('./Settings')),
  SettingsSummary: lazy(() => import('./Settings').then(m => ({ default: m.SettingsSummary }))),
  ownResult: true,
};

export default game;
