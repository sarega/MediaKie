import React from 'react';
import type { ShootingTakeStore, TakeSnapshot } from '../models/shootingTakes';

export type TakeProject = {
  store: ShootingTakeStore;
  update: (fn: (prev: ShootingTakeStore) => ShootingTakeStore, flush?: boolean) => Promise<void>;
  refresh: () => Promise<void>;
};
export const TakeContext = React.createContext<TakeProject | null>(null);
export const ShotContext = React.createContext<{
  studio?:import('../models/assets').ProductionStudio;
  onProduction?:(clipId?:string)=>void;
  onGeneratorReturn?:(link?:{show:()=>void})=>void;
  source?: TakeSnapshot;
  session?: import('../models/sessionShooting').SessionShot;
  keepPrompt?: (text:string)=>boolean;
  version?: import('../models/shootingBundles').BundleVersion;
  open: (takeId: string, mode?: 'new' | 'restore' | 'independent', versionId?: string) => void;
  savePlan: (plan: import('../models/shooting').ShootingPlan) => void;
  reveal?: (clipId:string)=>void;
  place: (snapshot: TakeSnapshot,newTrack?:boolean) => boolean;
  close: () => void;
}>({ open: () => {}, savePlan: () => {}, place: () => false, close: () => {} });
