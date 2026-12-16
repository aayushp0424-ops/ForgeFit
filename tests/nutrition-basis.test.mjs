import test from 'node:test';
import assert from 'node:assert/strict';
import { amountsFor, foodUnits, fromOpenFoodFacts, fromUSDA, STARTER_FOODS } from '../lib/foods.ts';

const off = {
  product_name: 'Fixture snack', serving_quantity: 30, serving_quantity_unit: 'g', serving_size: '30 g',
  nutriments: {'energy-kcal_100g': 200, proteins_100g: 10, carbohydrates_100g: 24, fat_100g: 7,
    fiber_100g: '0', sugars_100g: '   ', sodium_100g: 0.5, 'vitamin-d_100g': 0.000002},
};
const usda = {
  fdcId: 12, description: 'Fixture USDA snack', dataType: 'Branded', servingSize: 30, servingSizeUnit: 'g',
  foodNutrients: [{nutrientId:1008,value:200},{nutrientId:1003,value:10},{nutrientId:1005,value:24},{nutrientId:1004,value:7}],
};
test('known mass servings and ounces consistently scale per-100-gram amounts', () => {
  const parsed = fromOpenFoodFacts(off);
  assert.equal(parsed.servingGrams, 30);
  const serving = amountsFor(parsed, 30);
  assert.equal(serving.calories, 60);
  assert.equal(serving.protein, 3);
  const ounce = foodUnits(parsed).find(unit => unit.id === 'oz');
  assert.equal(amountsFor(parsed, ounce.grams).calories, 56.7);
  assert.equal(fromUSDA(usda).servingGrams, 30);
});
test('volume-only provider results are not misrepresented as mass entries', () => {
  assert.equal(fromOpenFoodFacts({...off, serving_quantity_unit: 'mL', serving_size: '250 mL'}), null);
  assert.equal(fromOpenFoodFacts({...off, serving_quantity_unit: undefined, serving_size: '1 bottle (12 fl oz)'}), null);
  assert.equal(fromOpenFoodFacts({...off, nutrition_data_per: '100mL'}), null);
  assert.equal(fromUSDA({...usda, servingSizeUnit: 'ML'}), null);
  assert.equal(fromUSDA({...usda, servingSizeUnit: undefined}), null);
  assert.ok(foodUnits(STARTER_FOODS.find(food => food.id === 'starter:milk')).some(unit => unit.id === 'ml'));
});
test('unknown Open Food Facts serving units never produce a fake gram serving', () => {
  assert.equal(fromOpenFoodFacts({...off, serving_quantity_unit: 'piece', serving_size: '1 piece'}).servingGrams, undefined);
  assert.equal(fromOpenFoodFacts({...off, serving_quantity_unit: undefined, serving_size: '1 bar (30 g)'}).servingGrams, 30);
  assert.equal(fromOpenFoodFacts({...off, serving_quantity_unit: undefined, serving_size: '1 bar (40 g)'}).servingGrams, undefined);
});
test('missing or malformed nutrients stay missing and recorded zero stays zero', () => {
  const parsed = fromOpenFoodFacts(off);
  assert.deepEqual(parsed.nutrients100, { fiber: 0, sodium: 500, vitaminD: 2 });
  assert.deepEqual(amountsFor(parsed, 30).nutrients, { fiber: 0, sodium: 150, vitaminD: 0.6 });
  for (const malformed of [null, false, [], '  ', '0x10']) {
    assert.equal(fromOpenFoodFacts({...off, nutriments: {...off.nutriments, proteins_100g: malformed}}), null);
  }
});
