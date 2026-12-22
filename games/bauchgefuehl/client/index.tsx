import { lazy } from 'react';
import type { ClientGame } from '@games/shared';
import type { BgAction, BgConfig, BgView } from '../shared/types';
import { messages } from './messages';

const game: ClientGame<BgView, BgAction, BgConfig> = {
  id: 'bauchgefuehl',
  messages,
  Game: lazy(() => import('./Game')),
  Tv: lazy(() => import('./Tv')),
  Settings: lazy(() => import('./Settings')),
  SettingsSummary: lazy(() => import('./Settings').then(m => ({ default: m.SettingsSummary }))),
  ownResult: true,
  ownTop: true,
};

export default game;
