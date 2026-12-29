import React from 'react';
import { X } from 'lucide-react';
import { ui } from '../../i18n';
import type { ProductionAsset, ProductionShot, ProductionStudio } from '../../models/assets';
import { shotDesigns, withdrawn } from '../../models/workshopDesign';
import { ToggleSwitch } from '../../ui/ToggleSwitch';
import { roleLabel, versionLabel } from './designLabels';

interface Props {
  studio: ProductionStudio;
  shot: ProductionShot;
  assets: ProductionAsset[];
  onChange: (patch: Partial<ProductionShot>) => void;
  open: (itemId: string, versionId: string) => void;
}
export function ShotDesigns({ studio, shot, assets, onChange, open }: Props) {
  if (!shot.workshopUses?.length) return null;
  return <section data-testid="shot-workshop-uses" className="space-y-2">
    <h4 className="text-xs font-semibold text-emerald-200">{ui('Workshop designs')}</h4>
    <p className="text-xs text-neutral-400">{ui('Enable a guide to send it with this shot. Separately selected references still apply.')}</p>
    {shotDesigns(studio, shot).map(({ approval, item, version, send }) => {
      const asset = assets.find(a => a.id === approval.assetId);
      const disabled=withdrawn(studio,approval.id);
      const name = [item.name, roleLabel(approval.role), versionLabel(version)].join(' · ');
      return <div key={approval.id} className="rounded-lg border border-neutral-700 p-2">
        <div className="flex items-center gap-2">
          <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs hover:text-emerald-200"
            onClick={() => open(item.id, version.id)} title={ui('Open in Workshop')}>
            <img className="h-12 w-14 shrink-0 rounded object-contain bg-black" src={asset?.url} alt="" />
            <span className="break-words">{name}</span>
          </button>
          <button type="button" disabled={shot.lockDesigns} aria-label={ui('Unlink {0} from this shot', name)} className="p-2 hover:text-red-300"
            onClick={() => onChange({ workshopUses: shot.workshopUses.filter(u => u.approvalId !== approval.id) })}>
            <X size={16}/>
          </button>
        </div>
        <div className="flex items-center justify-between gap-1 text-xs text-neutral-300">
          {disabled?ui('Withdrawn'):ui('Send as a reference')}
          <ToggleSwitch checked={send} disabled={disabled} label={ui('Send {0} as a reference', name)}
            onChange={send => onChange({ workshopUses: shot.workshopUses.map(u =>
              u.approvalId === approval.id ? { ...u, send } : u) })}/>
        </div>
      </div>;
    })}
  </section>;
}
