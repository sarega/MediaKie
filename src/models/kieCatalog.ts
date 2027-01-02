export interface KieCatalogModel {
  id:string;
  title:string;
  tasks:string[];
  pricing:string;
  badge?:'new'|'soon';
}
export interface KieCatalogCheck {
  checkedAt:string;
  badgesAvailable?:boolean;
  models:KieCatalogModel[];
  supportedIds:string[];
  chatModels?:KieCatalogModel[];
}
const mediaTasks = /image|video|audio|music|speech|lip sync/i;

export function kieCatalogModels(rows:unknown[],kind:"media"|"chat"="media"):KieCatalogModel[] {
  const accepted=kind==="chat"?/chat|llm|text[ _-]*to[ _-]*text|language model/i:mediaTasks;
  const active = new Map<string,KieCatalogModel>();
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const {model,title,taskType,pricingDesc} = row as Record<string,unknown>;
    if (typeof model !== 'string' || !/^[\w./-]{1,180}$/.test(model) || /nsfw[-_ ]?moderation/i.test(model)) continue;
    const tasks = Array.isArray(taskType) ? taskType.filter((task):task is string => typeof task === 'string' && accepted.test(task)).sort() : [];
    if (!tasks.length) continue;
    active.set(model,{id:model,title:typeof title === 'string' ? title.slice(0,240) : model,tasks,pricing:typeof pricingDesc === 'string' ? pricingDesc.slice(0,2000) : ''});
  }
  return [...active.values()].sort((a,b) => a.id.localeCompare(b.id));
}

export function compareKieCatalog(current:KieCatalogCheck, previous?:KieCatalogCheck|null) {
  const supported = new Set(current.supportedIds);
  const old = new Map(previous?.models.map(model => [model.id,model]) || []);
  return {
    unmapped:current.models.filter(model => !supported.has(model.id)),
    changed:previous ? current.models.filter(model => {
      const before = old.get(model.id);
      return !before || model.title !== before.title || model.pricing !== before.pricing ||
        model.tasks.join('|') !== before.tasks.join('|');
    }) : [],
    unlisted:previous ? previous.models.filter(model => supported.has(model.id) && !current.models.some(next => next.id === model.id)) : [],
  };
}
