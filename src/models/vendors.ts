import type {AIModel} from '../types';

const vendorNames: Record<string,string> = {
  Wan:'Alibaba',
  HappyWan:'Alibaba',
  HappyHorse:'Alibaba',
  'Z-Image':'Alibaba',
  Bytedance:'ByteDance',
  Flux:'Black Forest Labs',
  LTX:'Lightricks',
};

export const modelVendor = (model:Pick<AIModel,'provider'>) => vendorNames[model.provider] ?? model.provider;
