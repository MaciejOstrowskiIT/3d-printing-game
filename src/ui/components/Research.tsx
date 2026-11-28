import { PatentsCard } from './Prestige';
import { Quantum } from './Quantum';
import { Computer } from './research/computer';
import { ServerRacks } from './research/racks';
import { Tree } from './research/tree';

export function Research() {
  return (<div><Computer /><ServerRacks /><Quantum /><PatentsCard /><Tree /></div>);
}
