import { lazy } from 'react';
import type { ClientGame } from '@games/shared';
import type { HitsterAction, HitsterConfig, HitsterView } from '../shared/types';
import { messages } from './messages';

const game: ClientGame<HitsterView, HitsterAction, HitsterConfig> = {
  id: 'hitster',
  messages,
  Game: lazy(() => import('./Game')),
  Tv: lazy(() => import('./Tv')),
  Settings: lazy(() => import('./Settings')),
  SettingsSummary: lazy(() => import('./Settings').then(m => ({ default: m.SettingsSummary }))),
  ownResult: true,
  ownTop: true,
};

export default game;
