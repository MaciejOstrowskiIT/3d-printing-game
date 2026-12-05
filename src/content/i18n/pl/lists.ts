import { CLIENTS } from '../../clients';

/** Order clients and breakdown causes (indexed by id in the game state). */
export const clients = CLIENTS.map(client => client.orderName[0]);

export const causes = [
  'zatkana dysza',
  'odklejony wydruk',
  'pęknięty pasek',
  'spalona grzałka',
  'splątana szpula',
  'spaghetti zamiast wydruku',
  'wilgotny filament',
];
