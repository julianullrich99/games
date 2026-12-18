import { lazy } from 'react';
import type { ClientGame } from '@games/shared';
import type { EstimateAction, EstimateConfig, EstimateView } from '../shared/types';
import { messages } from './messages';

const game: ClientGame<EstimateView, EstimateAction, EstimateConfig> = {
  id: 'estimate',
  messages,
  Game: lazy(() => import('./Game')),
  Tv: lazy(() => import('./Tv')),
  Settings: lazy(() => import('./Settings')),
  SettingsSummary: lazy(() => import('./Settings').then(m => ({ default: m.SettingsSummary }))),
};

export default game;
