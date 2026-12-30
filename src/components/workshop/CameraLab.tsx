import { ui, useLanguage } from '../../i18n';
import { actionBlockout, type Chase } from '../../models/actionBlockout';
import { compileBlockout } from '../../models/blockout';
import React, { useState } from 'react';
import { createLocalId } from '../../lib/localId';
import type { ProductionAsset, ProductionStudio, ProductionLibrary, ProductionSequence } from '../../models/assets';
import {
  makeCameraScene,
  MAX_WORKSHOP_SCENES,
  type Workshop,
  type CameraScene,
} from '../../models/cameraLab';
import type { WorkshopTarget } from '../../models/workshopAnimatic';
import { workspaceDialog } from '../../ui/workspaceDialog';
import { SceneEditor } from './SceneEditor';

export interface LabProps {
  views?: React.ReactNode;
  onOpenShortcuts?:()=>void;
  initialShot?:string;
  onSelected?:()=>void;
  studio:ProductionStudio;
  assets:ProductionAsset[];
  projectId: string;
  workshop?: Workshop;
  sequence: ProductionSequence;
  onChange: (value: Workshop) => void;
  onSave: (value: Workshop) => Promise<ProductionLibrary>;
  onSent: (value: ProductionLibrary, target: WorkshopTarget, placement?:import('../../models/guideUpdates').GuideTarget) => void;
  full: boolean;
  rendering: boolean;
}

export default function CameraLab(props: LabProps) {
  const language=useLanguage();
  const { workshop, onChange, sequence, onSave } = props;
  React.useEffect(()=>{if(props.initialShot)props.onSelected?.();},[props.initialShot]);
  // Opening the page alone must not modify an existing project.
  const [initial] = useState<Workshop>(() => {
    const scene = makeCameraScene(sequence);
    return { version: 1, activeId: scene.id, scenes: [scene] };
  });
  const w = workshop ?? initial;
  const s = w.scenes.find((scene) => scene.id === w.activeId);
  const update = (value: CameraScene) =>
    onChange({ ...w, scenes: w.scenes.map((scene) => (scene.id === s.id ? value : scene)) });
  const select = (activeId: string) => onChange({ ...w, activeId });
  const insert = (scene: CameraScene) => {
    if (w.scenes.length >= MAX_WORKSHOP_SCENES)
      throw Error('This project has reached the Workshop scene limit.');
    const base = scene.title.trim() || 'Scene';
    let title = base,
      n = 1;
    while (w.scenes.some((o) => o.title === title)) title = base.slice(0, 92) + ' (' + ++n + ')';
    // A first example replaces just the unedited starter, never a saved scene.
    onChange({
      ...w,
      version: 1,
      activeId: scene.id,
      scenes: [...(workshop ? w.scenes : []), { ...scene, title }],
    });
  };
  const create = (kind: 'camera' | 'story' | 'empty' | 'copy' | 'motion' | Chase) => {
    if(kind==='air'||kind==='cars'||kind==='runners'){
      insert(compileBlockout(actionBlockout(kind,sequence,language==='th'),sequence));
      return;
    }
    if (kind === 'copy') {
      const copy = structuredClone(s);
      copy.id = createLocalId();
      copy.title = (s.title + ' copy').slice(0, 100);
      insert(copy);
    } else {
      const scene = makeCameraScene(sequence, kind);
      if (kind === 'empty')
        scene.title = 'Scene ' + String((workshop?.scenes.length ?? 0) + 1).padStart(2, '0');
      insert(scene);
    }
  };
  const remove = async () => {
    if (w.scenes.length <= 1) return;
    if (
      !(await workspaceDialog(
        'Delete camera scene',
        ui('Remove “{0}” from Workshop? Timelines and rendered clips will be kept.', s.title),
        'Delete scene',
      ))
    )
      return;
    const scenes = w.scenes.filter((item) => item.id !== s.id);
    onChange({ ...w, activeId: scenes[0].id, scenes });
  };
  return (
    <React.Fragment key={s.id}>
      <SceneEditor
        initialShot={props.initialShot}
        views={props.views}
        onOpenShortcuts={props.onOpenShortcuts}
        studio={props.studio}
        assets={props.assets}
        presets={w.presets??[]}
        setPresets={presets=>onChange({...w,presets})}
        starter={!workshop}
        projectId={props.projectId}
        full={props.full}
        onSent={props.onSent}
        rendering={props.rendering}
        s={s}
        scenes={w.scenes}
        edit={update}
        prepare={() => onSave(w)}
        create={create}
        insert={insert}
        removeScene={remove}
        selectScene={select}
      />
    </React.Fragment>
  );
}
