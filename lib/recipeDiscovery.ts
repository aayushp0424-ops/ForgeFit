import { STARTER_FOODS, amountsFor } from './foods';

const recipes = [
  { id:'banana-oats', name:'Banana peanut butter oats', instructions:'Simmer the oats in water until soft. Top with sliced banana and a swirl of peanut butter.', portions:[['oats',45],['banana',100],['pb',16]] },
  { id:'chicken-bowl', name:'Chicken, rice & broccoli bowl', instructions:'Warm the cooked rice, chicken and broccoli. Slice the chicken and serve everything together.', portions:[['chicken',120],['rice',150],['broccoli',90]] },
  { id:'salmon-rice', name:'Salmon & broccoli rice bowl', instructions:'Flake the cooked salmon over warm rice. Add the broccoli and serve.', portions:[['salmon',115],['rice',125],['broccoli',100]] },
  { id:'yogurt-apple', name:'Apple & Greek yogurt bowl', instructions:'Dice the apple, fold it through the yogurt, and finish with oats.', portions:[['yogurt',170],['apple',115],['oats',25]] },
] satisfies Array<{id:string;name:string;instructions:string;portions:Array<[string,number]>}>;

export const DISCOVER_RECIPES = recipes.map(({id,name,instructions,portions}) => ({
  id:'discovery:'+id,name,instructions,yieldServings:1,
  ingredients:portions.map(([id,grams])=>{
    const food=STARTER_FOODS.find(food=>food.id==='starter:'+id);
    if(!food)throw new Error('Missing recipe ingredient');
    return {id:food.id,name:food.name,detail:grams+' g',grams,...amountsFor(food,grams)};
  }),
}));
