import type {MediaCollection} from './mediaBins';
import type {ProductionAsset} from './assets';

export type RecoverMode='trash'|'removed';
export type RecoveryEntry={
  id:string;masterId:string;mode:RecoverMode;removedAt:string;sourceId:string;sourceName:string;
  asset:ProductionAsset;path:string[];collections:Pick<MediaCollection,'id'|'name'>[];sequences:string[];
};
export type RecoveryRow=ProductionAsset&{
  recovery:{mode:RecoverMode;sourceId:string;sourceName:string;path:string;at:string;masterId:string;
    memberships:string[];sourceExists:boolean;missing:boolean;protectedElsewhere:boolean};
};
export type RecoveryList={version:string;rows:RecoveryRow[];projects:{id:string;name:string;revision:number}[]};
export type PurgeScope='trash'|'project'|'shared';
