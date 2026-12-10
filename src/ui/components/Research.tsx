import { PatentsCard } from './Prestige';
import { Quantum } from './Quantum';
import { Computer } from './research/computer';
import { ServerRacks } from './research/racks';
import { Tree } from './research/tree';
import { useWide } from './workshop/orders';

/** Wide screens keep the machines above the tree. Phones (#317) put the tree right under the compact Computer bar,
 *  so what can be researched is the first thing on the tab; racks, the quantum machine and patents follow. */
export function Research() {
  const wide = useWide();
  if (wide) return (
    <div class="research-wide">
      <div class="research-machines"><Computer /><ServerRacks /><Quantum /></div>
      <PatentsCard />
      <Tree />
    </div>
  );
  return (<div class="research-tab"><Computer /><Tree /><ServerRacks /><Quantum /><PatentsCard /></div>);
}
