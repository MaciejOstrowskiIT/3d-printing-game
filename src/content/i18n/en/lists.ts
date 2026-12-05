import { CLIENTS } from '../../clients';

/** Order clients and breakdown causes (indexed by id in the game state). */
export const clients = CLIENTS.map(client => client.orderName[1]);

export const causes = [
  'clogged nozzle',
  'print came loose',
  'snapped belt',
  'burnt heater',
  'tangled spool',
  'spaghetti print',
  'wet filament',
];
