export type Habits = {
  orders90: number;
  pickups90: number;
  policy: 'normal'|'trusted'|'prepaid'|'manual';
  qualifies: boolean;
  unsettled: boolean;
};

const filters = [
  ['all','Semua'],
  ['repeat','Pelanggan berulang'],
  ['pickup','Ada pickup'],
  ['trusted','Pickup dipercayai'],
  ['eligible','Layak diluluskan'],
  ['unsettled','Tunggakan pickup']
] as const;
export type Group = typeof filters[number][0];
export type Counts = Record<Group, number>;

export function initialGroup():Group {
  const value = new URL(location.href).searchParams.get('crm_group');
  return filters.find(([group])=>group===value)?.[0] ?? 'all';
}

export function PickupFilters({group,counts,onSelect}:{
  group:Group;counts?:Counts;onSelect:(group:Group)=>void;
}) {
  const description = {
    all:'Kiraan 90 hari ikut order iCetak yang dah dibayar dan siap. Tunggakan termasuk pickup lama.',
    repeat:'Sekurang-kurangnya 2 order iCetak dibayar dan siap dalam 90 hari, termasuk pos.',
    pickup:'Sekurang-kurangnya 1 pickup dibayar dan diambil dalam 90 hari.',
    trusted:'Profil sudah diluluskan. Kelayakan semasa dan had setiap order masih disemak sebelum proses.',
    eligible:'Polisi Biasa dengan 3 atau lebih pickup dibayar dan diambil dalam 90 hari, tanpa tunggakan atau sekatan.',
    unsettled:'Barang sudah diambil tetapi bayaran belum dijelaskan. Order yang masih tunggu pickup tak dikira.'
  };
  return <section className="crm-segments" aria-label="Pelanggan tetap dan pickup">
    <div role="group" aria-label="Tapis pelanggan">
      {filters.map(([id,label])=><button type="button" key={id} aria-pressed={id===group}
        onClick={()=>onSelect(id)}>{label}<b>{counts?.[id]?.toLocaleString() ?? '–'}</b></button>)}
    </div>
    <small>{description[group]}</small>
  </section>;
}

export function PickupBadges({value:h}:{value?:Habits|null}) {
  if(!h)return null;
  return <>
    {h.policy==='trusted'&&<span className={'crm-pickup-badge '+(h.qualifies?'trusted':'review')}>
      {h.qualifies?'Pickup dipercayai':'Pickup dipercayai · perlu semakan'}
    </span>}
    {h.qualifies&&h.policy==='normal'&&<span className="crm-pickup-badge review">Layak diluluskan</span>}
    {h.unsettled&&<span className="crm-pickup-badge unpaid">Tunggakan pickup</span>}
    {h.policy==='manual'&&<span className="crm-pickup-badge">Staf sahaja</span>}
    {h.policy==='prepaid'&&<span className="crm-pickup-badge">Prepaid sahaja</span>}
    {(h.orders90>=2||h.pickups90>0)&&<span className="crm-pickup-badge history">
      {[h.orders90>=2&&h.orders90+' order siap',h.pickups90>0&&h.pickups90+' pickup','90 hari'].filter(Boolean).join(' · ')}
    </span>}
  </>;
}
