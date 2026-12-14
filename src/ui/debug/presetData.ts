/** Debug menu presets (#558): bundled together so production builds get one lazy chunk, loaded only on demand. */
import factory from '../../../promo/states/factory.json';
import garage from '../../../promo/states/garage.json';
import research from '../../../promo/states/research.json';
import space from '../../../promo/states/space.json';
import workshop from '../../../promo/states/workshop.json';
import afterPrestige from '../../../tests/fixtures/saves/after-prestige.json';
import midSpace from '../../../tests/fixtures/saves/mid-space.json';
import v8 from '../../../tests/fixtures/saves/v8.json';

export const PRESET_DATA = {
  garage, workshop, research, factory, space, 'mid-space': midSpace, 'after-prestige': afterPrestige, v8,
};
