// Internal inventory only. No executable locations are exposed to proposals.
export const engineManifest = {
  version: 1,
  motion: {core:'0.10.87',player:'0.10.87',sdk:'0.10.87',parsers:'0.10.87',lint:'0.10.87',license:'Apache-2.0',source:'ExplainerPlan/1'},
  preset: {bloodshot:'0.1.2',blood:'0.0.23',platform:'darwin-arm64',
    sha256:'af3ef66789325620e4f1739ad49478c517a2901538c0d94ab25a414a2d448076'}
} as const;

export function engineCapabilities(verified:{
  template?:boolean;composition?:boolean;producer?:boolean;preset?:boolean;studies?:boolean;compiler?:boolean;
}={}){
  return {
    'motion.template':verified.template===true?'review-only':'Renderer not verified',
    'motion.composition':verified.composition===true?'review-only':'SDK not verified',
    'motion.render':verified.producer===true?'review-only':'Producer not verified',
    '3d.preset':verified.preset===true?'review-only':'Preset runtime not verified',
    '3d.parameterized':verified.studies===true?'review-only':'Studies not verified',
    '3d.custom':verified.compiler===true?'review-only':'Compiler not verified',
    '3d.assetBridge':verified.compiler===true||verified.studies===true?'review-only':'GLB export unavailable',
    '3d.modelInput':verified.compiler===true?'review-only':'Compiler not verified',
    'motion.arbitraryCode':'Disabled',
    '3d.arbitraryCode':'Disabled'
  } as const;
}
