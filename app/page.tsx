"use client";

import { foodLogDates, MAX_FOOD_LOG_DATES } from "../lib/foodLogDates";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  Activity, ArrowUpRight, CalendarDays, Check, Camera, Sparkles,
  ChevronLeft, ChevronRight, CircleHelp, Dumbbell, Flame, Home,
  Info, Leaf, Plus, Scale, Search, Settings, ShieldCheck,
  Target, Trash2, TrendingUp, UtensilsCrossed, X, Droplets, Footprints, Heart, BookOpen, Copy, Upload, BarChart3, HeartPulse, Smartphone, RefreshCw,
  type LucideIcon,
} from "lucide-react";
import BarcodeScanner from "./components/BarcodeScanner";
import { BottomSheet } from "./components/BottomSheet";
import { NutritionGoalEditor, NutritionDisplaySettings } from "./components/NutritionGoalEditor";
import { FastMacroLog } from "./components/FastMacroLog";
import { VoiceFoodSearch } from "./components/VoiceFoodSearch";
import { PremiumReports } from "./components/PremiumReports";
import { FastingTracker, WorkoutRoutines } from "./components/WellnessTools";
import { DISCOVER_RECIPES } from "../lib/recipeDiscovery";
import { EMPTY_NUTRITION, readNutrition, goalsForDay, netCarbEstimate, validDay, type Goal, type NutritionPreferences } from "../lib/premiumNutrition";
import { Brand, Pill, Ring, MetricBar, Empty, SectionHeader, ActionButton, n } from "./components/ui";
import { isHealthBridgeAvailable, requestAppleHealthAccess, fetchRecentAppleHealthSteps, disconnectAppleHealth, mergeAppleHealthSteps } from "../lib/healthBridge";
import { STARTER_FOODS, NUTRIENTS, nutrientKeys, foodUnits, amountsFor, scaledNutrients, sumNutrients, type Nutrients, type CatalogFood } from "../lib/foods";

type Screen = "home" | "food" | "train" | "activity" | "coach" | "progress" | "settings";
type Meal = "Breakfast" | "Lunch" | "Dinner" | "Snacks";
type FoodItem = { id: string; name: string; detail: string; calories: number; protein: number; carbs: number; fat: number; nutrients?: Nutrients };
type FoodLog = FoodItem & { logId: string; meal: Meal; date: string; servings: number; loggedAt: number; portionLabel?: string; source?: string; eatenAt?: string };
type WorkoutLog = { id: string; exercise: string; sets: number; reps: number; weight: number; date: string; loggedAt: number; cardioCalories?: number };
type WeightLog = { id: string; weight: number; date: string; loggedAt: number };
type Goals = Goal;
type WaterLog = { id: string; date: string; amountOz: number; loggedAt: number };
type ActivityPrefs = { waterOz: number; stepGoal: number; bodyWeightLb: number; creditStepCalories: boolean; creditWorkoutCalories: boolean };
type RecipeIngredient = FoodItem & { grams: number };
type SavedRecipe = { id: string; name: string; yieldServings: number; ingredients: RecipeIngredient[]; createdAt: number };
type Store = { foods: FoodLog[]; workouts: WorkoutLog[]; weights: WeightLog[]; water: WaterLog[]; steps: Record<string, number>; stepSources: Record<string, "manual" | "csv" | "healthkit">; goals: Goals; nutritionPrefs: NutritionPreferences; activityPrefs: ActivityPrefs; healthSync: { enabled: boolean; lastSync?: string }; favoriteIds: string[]; favoriteSnapshots: FoodLog[]; recipes: SavedRecipe[] };

const DEFAULT_GOALS: Goals = { calories: 2300, protein: 160, carbs: 250, fat: 75 };
const DEFAULT_ACTIVITY_PREFS: ActivityPrefs = { waterOz: 80, stepGoal: 8000, bodyWeightLb: 0, creditStepCalories: true, creditWorkoutCalories:false };
const INITIAL_STORE: Store = { foods: [], workouts: [], weights: [], water: [], steps: {}, stepSources: {}, goals: DEFAULT_GOALS, nutritionPrefs:EMPTY_NUTRITION, activityPrefs: DEFAULT_ACTIVITY_PREFS, healthSync: { enabled: false }, favoriteIds: [], favoriteSnapshots: [], recipes: [] };
const MEALS: Meal[] = ["Breakfast", "Lunch", "Dinner", "Snacks"];

const NAV: { id: Screen; label: string; icon: LucideIcon }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "food", label: "Food", icon: UtensilsCrossed },
  { id: "train", label: "Train", icon: Dumbbell },
  { id: "activity", label: "Activity", icon: Footprints },
  { id: "coach", label: "Coach", icon: Sparkles },
  { id: "progress", label: "Progress", icon: TrendingUp },
  { id: "settings", label: "Settings", icon: Settings },
];
const MOBILE_TABS = NAV.filter(({ id }) => id === "home" || id === "food" || id === "train" || id === "progress");
const QUICK_ACTIONS: { id: Screen; label: string; icon: LucideIcon }[] = [
  { id: "food", label: "Log a meal", icon: UtensilsCrossed },
  { id: "train", label: "Log a workout", icon: Dumbbell },
  { id: "activity", label: "Water & steps", icon: Droplets },
  { id: "coach", label: "Meal coach", icon: Sparkles },
];
const NAV_HISTORY_KEY = "forgefitNavigation";
const finite = (x: number, fallback = 0) => Number.isFinite(x) ? Math.max(0, x) : fallback;
const waterMl = (ounces: number) => Math.round(ounces * 29.5735);
// Estimate extra calories ABOVE resting metabolism from walking, assuming moderate pace.
// Rough baseline: 280 active kcal / 10,000 steps for a 154 lb (70 kg) walker.
// Body weight scales the estimate; pace, terrain, and stride are not measured.
const walkingActiveCalories = (steps: number, weightLb: number) =>
  weightLb > 0 ? Math.round(steps * 0.028 * (weightLb / 154)) : 0;
function dateKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const uid = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;
function sumFoods(logs: FoodLog[]) {
  return logs.reduce((s, f) => ({
    calories: s.calories + f.calories * f.servings,
    protein: s.protein + f.protein * f.servings,
    carbs: s.carbs + f.carbs * f.servings,
    fat: s.fat + f.fat * f.servings,
  }), { calories: 0, protein: 0, carbs: 0, fat: 0 });
}
function loadStore(): Store {
  try {
    const raw = window.localStorage.getItem("forgefit:v1");
    if (!raw) return INITIAL_STORE;
    const obj: Partial<Store> = JSON.parse(raw);
    return {
      foods: Array.isArray(obj.foods) ? obj.foods : [],
      workouts: Array.isArray(obj.workouts) ? obj.workouts : [],
      weights: Array.isArray(obj.weights) ? obj.weights : [],
      water: Array.isArray(obj.water) ? obj.water : [],
      steps: obj.steps && typeof obj.steps === "object" && !Array.isArray(obj.steps) ? obj.steps : {},
      stepSources: obj.stepSources && typeof obj.stepSources === "object" && !Array.isArray(obj.stepSources) ? obj.stepSources : {},
      favoriteIds: Array.isArray(obj.favoriteIds) ? obj.favoriteIds.filter((v): v is string => typeof v === "string") : [],
      favoriteSnapshots: Array.isArray(obj.favoriteSnapshots) ? obj.favoriteSnapshots.filter((f): f is FoodLog => !!f && typeof f.name==='string' && typeof f.id==='string') : [],
      recipes: Array.isArray(obj.recipes) ? obj.recipes.filter((r): r is SavedRecipe => Boolean(r && typeof r.name === "string" && Array.isArray(r.ingredients) && r.yieldServings > 0)) : [],
      goals: { ...DEFAULT_GOALS, ...obj.goals },
      nutritionPrefs: readNutrition(obj.nutritionPrefs),
      activityPrefs: { ...DEFAULT_ACTIVITY_PREFS, ...obj.activityPrefs },
      healthSync: { enabled: obj.healthSync?.enabled === true, lastSync: typeof obj.healthSync?.lastSync === "string" ? obj.healthSync.lastSync : undefined },
    };
  } catch { return INITIAL_STORE; }
}

export default function ForgeFit() {
  const [screen, setScreen] = useState<Screen>("home");
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const closeQuickActions = useCallback(() => setQuickActionsOpen(false), []);
  const mainRef = useRef<HTMLElement>(null);
  const foodSearchRef = useRef<HTMLInputElement>(null);
  const didNavigate = useRef(false);
  const [data, setData] = useState<Store>(INITIAL_STORE);
  const [hydrated, setHydrated] = useState(false);
  const [search, setSearch] = useState("");
  const [meal, setMeal] = useState<Meal>("Breakfast");
  const [diaryDate,setDiaryDate] = useState(dateKey());
  const [catalogResults,setCatalogResults] = useState<CatalogFood[]>(STARTER_FOODS);
  const [searchHasRun,setSearchHasRun] = useState(false);
  const [foodLoading,setFoodLoading] = useState(false);
  const [catalogNotice,setCatalogNotice] = useState('Search Open Food Facts + USDA, or choose from starter foods.');
  const [scannerOpen,setScannerOpen] = useState(false);
  const [selectedFood,setSelectedFood] = useState<CatalogFood|null>(null);
  const closePortionPicker = useCallback(() => setSelectedFood(null), []);
  const [foodQuantity,setFoodQuantity] = useState('1');
  const [foodUnit,setFoodUnit] = useState('serving');
  const [portionExtraDates,setPortionExtraDates] = useState<string[]>([]);
  const portionSubmitted = useRef(false);
  const selectedDiaryDates = foodLogDates(diaryDate, portionExtraDates);
  const [coachQuestion,setCoachQuestion] = useState('What should I make for dinner that fits my macros?');
  const [coachIngredients,setCoachIngredients] = useState('');
  const [coachMeal,setCoachMeal] = useState<Meal>('Dinner');
  const [coachDiet,setCoachDiet] = useState('None');
  const [coachAvoid,setCoachAvoid] = useState('');
  const [recipeOpen,setRecipeOpen] = useState(false);
  const [recipeName,setRecipeName] = useState('');
  const [recipeYield,setRecipeYield] = useState('2');
  const [recipeDraft,setRecipeDraft] = useState<RecipeIngredient[]>([]);
  const [portionDestination,setPortionDestination] = useState<'diary'|'recipe'>('diary');
  const [quickList,setQuickList] = useState<'recent'|'favorites'>('recent');
  const [progressRange,setProgressRange] = useState<7|30|90>(30);
  const [coachLoading,setCoachLoading] = useState(false);
  const [coachAnswer,setCoachAnswer] = useState('');
  const [coachMode,setCoachMode] = useState<'ai'|'smart'|''>('');
  const [coachNotice,setCoachNotice] = useState('');

  const [showCustom, setShowCustom] = useState(false);
  const [custom, setCustom] = useState({ name: "", calories: "", protein: "", carbs: "", fat: "", fiber: "", sugar: "", sodium: "" });
  const [workout, setWorkout] = useState({ exercise: "", sets: "3", reps: "10", weight: "0" });
  const [weightInput, setWeightInput] = useState("");
  const [fastMacroOpen, setFastMacroOpen] = useState(false);
  const closeFastMacro = useCallback(()=>setFastMacroOpen(false),[]);
  const [activityInput, setActivityInput] = useState(DEFAULT_ACTIVITY_PREFS);
  const [waterInput, setWaterInput] = useState("16.9");
  const [stepsInput, setStepsInput] = useState("");
  const [healthAvailable, setHealthAvailable] = useState(false);
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthSession, setHealthSession] = useState(false);
  const healthOperation = useRef(0);
  const healthInFlight = useRef(false);
  const latestHealthData = useRef(data);
  useLayoutEffect(()=>{latestHealthData.current=data;},[data]);
  const [healthNotice, setHealthNotice] = useState("");
  const [toast, setToast] = useState("");
  const today = dateKey();

  useEffect(() => {
    const saved = loadStore();
    setData(saved);
    setActivityInput(saved.activityPrefs);
    setHealthAvailable(isHealthBridgeAvailable());
    const resolveHash = () => {
      const fragment = window.location.hash.slice(1);
      setScreen(NAV.some((item) => item.id === fragment) ? fragment as Screen : "home");
    };
    resolveHash();
    const onLocationChange = () => {
      didNavigate.current = true;
      closeQuickActions();
      resolveHash();
    };
    window.addEventListener("popstate", onLocationChange);
    window.addEventListener("hashchange", onLocationChange);
    setHydrated(true);
    return () => {
      window.removeEventListener("popstate", onLocationChange);
      window.removeEventListener("hashchange", onLocationChange);
    };
  }, [closeQuickActions]);
  useLayoutEffect(() => {
    if (!didNavigate.current) return;
    didNavigate.current = false;
    window.scrollTo({ top: 0, behavior: "instant" });
    mainRef.current?.focus({ preventScroll: true });
  }, [screen]);
  useEffect(() => {
    if (!hydrated) return;
    try { window.localStorage.setItem("forgefit:v1", JSON.stringify(data)); } catch { /* browser storage disabled/full */ }
  }, [data, hydrated]);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(""), 2900);
    return () => window.clearTimeout(t);
  }, [toast]);

  const todayFoods = useMemo(() => data.foods.filter((food) => food.date === today), [data.foods, today]);
  const diaryFoods = useMemo(()=> data.foods.filter(food=>food.date===diaryDate),[data.foods,diaryDate]);
  const diaryTotals = useMemo(()=>sumFoods(diaryFoods),[diaryFoods]);
  const totals = useMemo(() => sumFoods(todayFoods), [todayFoods]);
  const todayWorkouts = data.workouts.filter(w => w.date === today);
  const todaySteps = finite(Number(data.steps[today] ?? 0));
  const todayWaterLogs = data.water.filter(item => item.date === today);
  const todayWaterOz = todayWaterLogs.reduce((sum, item) => sum + finite(item.amountOz), 0);
  const latestWeight = data.weights.length ? [...data.weights].sort((a, b) => b.loggedAt - a.loggedAt)[0] : null;
  const estimateWeightLb = data.activityPrefs.bodyWeightLb || latestWeight?.weight || 0;
  const canEstimateSteps = estimateWeightLb > 0;
  const stepCalories = walkingActiveCalories(todaySteps, estimateWeightLb);
  const creditedStepCalories = data.activityPrefs.creditStepCalories ? stepCalories : 0;
  const creditedWorkoutCalories = data.activityPrefs.creditWorkoutCalories ? todayWorkouts.reduce((sum, entry)=>sum+finite(entry.cardioCalories??0),0) : 0;
  const todayGoals = goalsForDay(today,data.goals,data.nutritionPrefs);
  const netCalories = totals.calories - creditedStepCalories - creditedWorkoutCalories;
  const remaining = todayGoals.calories - netCalories;
  const dayNetCarbs = netCarbEstimate(diaryFoods);
  const saveNutrition = (goals:Goal,nutritionPrefs:NutritionPreferences) => setData(d=>({...d,goals,nutritionPrefs}));
  const quickAddMacros = ({name,dates,time,...macros}:Goal & {name:string;dates:string[];time?:string}) => {
    const loggedAt=Date.now();
    const items:FoodLog[]=dates.map(date=>({ ...macros,id:uid(),logId:uid(),name,detail:"Manually entered macros",meal,date,loggedAt,servings:1,eatenAt:time }));
    setData(d=>({...d,foods:[...d.foods,...items]}));
    closeFastMacro();
    setToast(dates.length===1?"Food entry added":`Food entry added to ${dates.length} dates`);
  };
  const filteredFoods = searchHasRun ? catalogResults : STARTER_FOODS.filter(f => `${f.name} ${f.brand || ''}`.toLowerCase().includes(search.toLowerCase()));
  const selectedUnits = selectedFood ? foodUnits(selectedFood):[];
  const selectedGramFactor = selectedUnits.find(u=>u.id===foodUnit)?.grams || 1;
  const foodGrams = Math.max(0, Number(foodQuantity)||0)*selectedGramFactor;
  const previewMacros = selectedFood ? amountsFor(selectedFood,foodGrams):null;
  const go = (next: Screen, replace = false) => {
    closeQuickActions();
    if (next === screen) {
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    const url = next === "home" ? window.location.pathname + window.location.search : `#${next}`;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState({ [NAV_HISTORY_KEY]: true }, "", url);
    didNavigate.current = true;
    setScreen(next);
  };
  const goBack = () => {
    if (window.history.state?.[NAV_HISTORY_KEY]) window.history.back();
    else go("home", true);
  };
  const addFood = (food: FoodItem) => {
    const log: FoodLog = { ...food, logId: uid(), date: diaryDate, meal, servings: 1, loggedAt: Date.now() };
    setData(d => ({ ...d, foods: [...d.foods, log] }));
    setToast(`${food.name} added to ${meal.toLowerCase()}`);
  };
  const selectCatalogFood = (food:CatalogFood, destination:'diary'|'recipe'='diary') => {
    portionSubmitted.current = false;
    setPortionDestination(destination);
    setSelectedFood(food);
    setPortionExtraDates([]);
    setFoodUnit(food.servingGrams ? 'serving':'g');
    setFoodQuantity(food.servingGrams ? '1':'100');
  };
  const logSelectedFood = (e:FormEvent) => {
    e.preventDefault();
    if (portionSubmitted.current) return;
    if(!selectedFood || !Number.isFinite(foodGrams) || foodGrams<=0 || foodGrams>10000) {setToast('Choose a portion between 0 and 10,000 g.');return;}
    const macros = amountsFor(selectedFood, foodGrams);
    const unitName=selectedUnits.find(u=>u.id===foodUnit)?.name || 'grams';
    const label=`${foodQuantity} ${unitName} (${n(foodGrams,1)} g)`;
    if (portionDestination === 'recipe') {
      portionSubmitted.current = true;
      setRecipeDraft(d=>[...d,{id:selectedFood.id,name:selectedFood.name,detail:label,grams:foodGrams,...macros}]);
      setToast(`${selectedFood.name} added to recipe`);
    } else {
      const dates = selectedDiaryDates;
      if (!dates) {setToast('Choose up to seven different valid diary dates.');return;}
      portionSubmitted.current = true;
      const loggedAt=Date.now();
      const portions=dates.map(date=>({id:selectedFood.id,name:selectedFood.name,detail:label,...macros,
        meal,date,servings:1,logId:uid(),loggedAt,portionLabel:label,source:selectedFood.source}));
      setData(d=>({...d,foods:[...d.foods,...portions]}));
      setToast(dates.length>1?`${selectedFood.name} added to ${dates.length} dates`:`${selectedFood.name} added to ${meal} on ${diaryDate}`);
    }
    setSelectedFood(null);
  };
  const searchCatalog = async (e?:FormEvent, explicitQuery?:string) => {
    e?.preventDefault();
    const query=explicitQuery ?? search;
    if(query.trim().length < 2) {setSearchHasRun(false);setCatalogResults(STARTER_FOODS);setCatalogNotice('Type at least 2 characters to search live sources.');return;}
    setSearchHasRun(true);setFoodLoading(true);setCatalogNotice('Searching food databases…');
    try {
      const response=await fetch(`/api/foods?q=${encodeURIComponent(query.trim())}`);
      const payload=await response.json() as {foods?:CatalogFood[];notices?:string[];error?:string};
      if(!response.ok) throw new Error(payload.error || 'Food search failed');
      setCatalogResults(payload.foods||[]);
      setCatalogNotice((payload.notices||[]).join(' ') || `${payload.foods?.length||0} results from Open Food Facts, USDA and starter catalog. Check nutrition labels.`);
    } catch {setCatalogNotice('Could not reach food databases. Showing matching starter foods.');setCatalogResults(STARTER_FOODS);}
    finally {setFoodLoading(false);}
  };
  const findBarcode = async (barcode:string) => {
    setScannerOpen(false);go('food');
    setSearchHasRun(true);setFoodLoading(true);setSearch('');setCatalogNotice('Looking up barcode '+barcode+'…');
    try {
      const response=await fetch(`/api/foods?barcode=${encodeURIComponent(barcode)}`);
      const payload=await response.json() as {foods?:CatalogFood[];notices?:string[];error?:string};
      if(!response.ok) throw new Error(payload.error||'Invalid barcode');
      setCatalogResults(payload.foods || []);
      setCatalogNotice(payload.foods?.length ? `Barcode ${barcode} found. Verify product and serving details.` : `Barcode ${barcode} wasn't found with a complete label. Create a custom food or search by name.`);
      if(payload.foods?.[0]) selectCatalogFood(payload.foods[0]);
    } catch {setCatalogResults([]);setCatalogNotice('Barcode lookup failed. Check your connection or try searching by name.');}
    finally {setFoodLoading(false);}
  };
  const askCoach = async (e:FormEvent) => {
    e.preventDefault();if(!coachQuestion.trim())return;
    setCoachLoading(true);setCoachAnswer('');setCoachNotice('');
    try {
      const response=await fetch('/api/meal-coach',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({question:coachQuestion,ingredients:coachIngredients,avoid:coachAvoid,dietary:coachDiet,meal:coachMeal,
      remainingCalories:Math.max(0,remaining),remainingProtein:Math.max(0,todayGoals.protein-totals.protein)})});
      const result=await response.json() as {answer?:string;mode?:'ai'|'smart';notice?:string;error?:string};
      if(!response.ok || !result.answer)throw new Error(result.error || 'Coach unavailable');
      setCoachAnswer(result.answer);setCoachMode(result.mode || 'smart');setCoachNotice(result.notice||'');
    }catch{setCoachNotice('The meal coach is temporarily unavailable. Please try again.');}
    finally{setCoachLoading(false);}
  };
  const addCustom = (e: FormEvent) => {
    e.preventDefault();
    if (!custom.name.trim()) return;
    const nutrients:Nutrients={};
    for(const key of (['fiber','sugar','sodium'] as const)) if(custom[key].trim())nutrients[key]=finite(Number(custom[key]));
    addFood({ id: uid(), name: custom.name.trim(), detail: "Custom entry · 1 serving", calories: finite(Number(custom.calories)), protein: finite(Number(custom.protein)), carbs: finite(Number(custom.carbs)), fat: finite(Number(custom.fat)),nutrients:Object.keys(nutrients).length?nutrients:undefined });
    setCustom({ name: "", calories: "", protein: "", carbs: "", fat: "", fiber: "", sugar: "", sodium: "" });
    setShowCustom(false);
  };
  const addWorkout = (e: FormEvent) => {
    e.preventDefault();
    if (!workout.exercise.trim()) return;
    const w: WorkoutLog = { id: uid(), exercise: workout.exercise.trim(), sets: Math.max(1, Math.floor(finite(Number(workout.sets), 1))), reps: Math.max(1, Math.floor(finite(Number(workout.reps), 1))), weight: finite(Number(workout.weight)), date: dateKey(), loggedAt: Date.now() };
    setData(d => ({ ...d, workouts: [w, ...d.workouts] }));
    setWorkout({ exercise: "", sets: "3", reps: "10", weight: "0" });
    setToast("Workout set added");
  };
  const addWeight = (e: FormEvent) => {
    e.preventDefault();
    const val = Number(weightInput);
    if (!Number.isFinite(val) || val <= 0) return;
    const log: WeightLog = { id: uid(), weight: val, date: dateKey(), loggedAt: Date.now() };
    setData(d => ({ ...d, weights: [log, ...d.weights] }));
    setWeightInput("");
    setToast("Weight saved");
  };
  const addWater = (amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0 || amount > 128) { setToast("Enter 0.1–128 fl oz per drink"); return; }
    const item: WaterLog = { id: uid(), date: dateKey(), amountOz: Math.round(amount * 10) / 10, loggedAt: Date.now() };
    setData(d => ({ ...d, water: [...d.water, item] }));
    setToast(`${n(item.amountOz, 1)} fl oz added`);
  };
  const addCustomWater = (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(waterInput);
    if (!Number.isFinite(amount) || amount <= 0) return;
    addWater(amount);
  };
  const deleteWater = (id: string) => setData(d => ({ ...d, water: d.water.filter(w => w.id !== id) }));
  // Native only, user-triggered, and one total per date. No background polls.
  const syncAppleHealth = async (connect: boolean) => {
    if (!isHealthBridgeAvailable() || healthInFlight.current || (!connect && !healthSession)) return;
    const operation=++healthOperation.current;
    healthInFlight.current=true;
    setHealthBusy(true);
    setHealthNotice("");
    try {
      if (connect) {
        await requestAppleHealthAccess();
        if (operation!==healthOperation.current) return;
        // This confirms only the wrapper's opt-in, never Apple's read grant.
        setHealthSession(true);
      }
      const dates=Array.from({length:7},(_,i)=>{const day=new Date();day.setHours(12,0,0,0);day.setDate(day.getDate()-i);return dateKey(day);});
      const imported=await fetchRecentAppleHealthSteps(dates);
      if (operation!==healthOperation.current) return;
      const snapshot=latestHealthData.current;
      const result=mergeAppleHealthSteps(snapshot.steps,snapshot.stepSources,imported);
      if (result.updated>0) {
        const lastSync=new Date().toISOString();
        setData(d=>{const {steps,stepSources}=mergeAppleHealthSteps(d.steps,d.stepSources,imported);return {...d,steps,stepSources,healthSync:{enabled:true,lastSync}};});
        if (result.stepSources[dates[0]]==="healthkit"&&Object.hasOwn(imported,dates[0])) setStepsInput(String(result.steps[dates[0]]));
      }
      const days=(count:number)=>`${count} ${count===1?"day":"days"}`;
      setHealthNotice(result.updated || result.kept
        ? `Imported ${days(result.updated)} from Apple Health.${result.kept ? ` Kept ${days(result.kept)} of manual or CSV entries.`:""}`
        : "No steps were available to import. Apple doesn’t tell ForgeFit whether read access was denied. Check Health permissions or try after recording some steps. Existing entries weren’t changed.");
    } catch (err) {
      if(operation===healthOperation.current) {
        if(err instanceof Error && /connect.*session/i.test(err.message)) setHealthSession(false);
        setHealthNotice(err instanceof Error ? err.message : "Apple Health steps couldn’t be imported.");
      }
    } finally {
      if(operation===healthOperation.current) {healthInFlight.current=false;setHealthBusy(false);}
    }
  };
  const disconnectHealth = async () => {
    const operation=++healthOperation.current;
    healthInFlight.current=true;
    setHealthBusy(true);
    setHealthSession(false);
    setData(d=>({...d,healthSync:{...d.healthSync,enabled:false}}));
    const message="Apple Health disconnected for this session. Existing steps are kept. To revoke permission, use the Health app’s access settings.";
    try {
      await disconnectAppleHealth();
      if(operation===healthOperation.current)setHealthNotice(message);
    } catch {
      if(operation===healthOperation.current)setHealthNotice("ForgeFit stopped requesting steps. Close and reopen the iPhone app to end the native session.");
    } finally {
      if(operation===healthOperation.current){healthInFlight.current=false;setHealthBusy(false);}
    }
  };
  const setTodaySteps = (e: FormEvent) => {
    e.preventDefault();
    const count = Number(stepsInput);
    if (!Number.isFinite(count) || !Number.isInteger(count) || count < 0 || count > 100000) { setToast("Enter 0–100,000 whole steps"); return; }
    setData(d => ({ ...d, steps: { ...d.steps, [dateKey()]: count }, stepSources: {...d.stepSources,[dateKey()]:"manual"} }));
    setStepsInput(String(count));
    setToast(`Completed steps saved: ${n(count)} (goal unchanged)`);
  };
  const setStepGoal = (e:FormEvent) => {
    e.preventDefault();
    const value=Number(activityInput.stepGoal);
    if(!Number.isInteger(value)||value<=0||value>100000){setToast('Step goal must be 1–100,000.');return;}
    setData(d=>({...d,activityPrefs:{...d.activityPrefs,stepGoal:value}}));
    setToast(`Step goal set to ${n(value)}. Completed steps unchanged.`);
  };
  const saveWalkingWeight = (e:FormEvent) => {
    e.preventDefault();
    const value=Number(activityInput.bodyWeightLb);
    if(!Number.isFinite(value)||value<=0||value>1500){setToast('Enter a valid weight in lb.');return;}
    setData(d=>({...d,activityPrefs:{...d.activityPrefs,bodyWeightLb:value}}));
    setToast('Walking estimate weight saved; Home calorie balance updated.');
  };
  const incrementSteps = (amount: number) => {
    const next = Math.min(100000, todaySteps + amount);
    setData(d => ({ ...d, steps: { ...d.steps, [dateKey()]: next }, stepSources: {...d.stepSources,[dateKey()]:"manual"} }));
    setStepsInput(String(next));
    setToast(`${n(amount)} steps added`);
  };
  const saveActivityPrefs = (e: FormEvent) => {
    e.preventDefault();
    const clean = {
      waterOz: Math.min(300, Math.max(1, finite(Number(activityInput.waterOz), 80))),
      stepGoal: Math.min(100000, Math.max(1, Math.round(finite(Number(activityInput.stepGoal), 8000)))),
      bodyWeightLb: activityInput.bodyWeightLb === 0 ? 0 : Math.min(1500, Math.max(1, finite(Number(activityInput.bodyWeightLb)))),
      creditStepCalories: Boolean(activityInput.creditStepCalories),
      creditWorkoutCalories: Boolean(activityInput.creditWorkoutCalories),
    };
    setData(d => ({ ...d, activityPrefs: clean }));
    setActivityInput(clean);
    setToast("Activity settings saved");
  };
  // Store snapshots for one-tap re-logging; do not re-scale nutritional values.
  const quickFoods = useMemo(() => {
    const seen = new Set<string>();
    const candidates=quickList==='favorites'?[...data.favoriteSnapshots,...data.foods]:data.foods;
    return [...candidates].sort((a,b)=>b.loggedAt-a.loggedAt).filter(f=>{
      if(seen.has(f.id))return false;
      seen.add(f.id);
      return quickList==='recent' || data.favoriteIds.includes(f.id);
    }).slice(0,15);
  },[data.foods,data.favoriteIds,data.favoriteSnapshots,quickList]);
  const toggleFavorite=(id:string)=>setData(d=>{
    const already=d.favoriteIds.includes(id);
    const source=d.foods.find(f=>f.id===id)||d.favoriteSnapshots.find(f=>f.id===id);
    return {...d,favoriteIds:already?d.favoriteIds.filter(x=>x!==id):[...d.favoriteIds,id],favoriteSnapshots:already?d.favoriteSnapshots.filter(f=>f.id!==id):(source?[source,...d.favoriteSnapshots.filter(f=>f.id!==id)]:d.favoriteSnapshots)};
  });
  const logAgain=(f:FoodLog)=>{
    setData(d=>({...d,foods:[...d.foods,{...f,logId:uid(),date:diaryDate,meal,loggedAt:Date.now()}]}));
    setToast(`${f.name} added to ${meal}`);
  };
  const copyPreviousMeal=()=>{
    const date=new Date(`${diaryDate}T12:00:00`);date.setDate(date.getDate()-1);
    const previous=dateKey(date);
    const copied=data.foods.filter(f=>f.date===previous && f.meal===meal);
    if(!copied.length){setToast(`No ${meal.toLowerCase()} entries on ${previous}`);return;}
    setData(d=>({...d,foods:[...d.foods,...copied.map(f=>({...f,logId:uid(),date:diaryDate,loggedAt:Date.now(),eatenAt:undefined}))]}));
    setToast(`${copied.length} foods copied from ${previous}`);
  };
  const recipeNutrition=(ingredients:RecipeIngredient[])=>{
    const totals=ingredients.reduce((a,f)=>({calories:a.calories+f.calories,protein:a.protein+f.protein,carbs:a.carbs+f.carbs,fat:a.fat+f.fat}),{calories:0,protein:0,carbs:0,fat:0});
    return {...totals,nutrients:sumNutrients(ingredients.map(f=>f.nutrients))};
  };
  const saveRecipe=(e:FormEvent)=>{
    e.preventDefault();const servings=Number(recipeYield);
    if(!recipeName.trim()||recipeDraft.length===0||!Number.isInteger(servings)||servings<1||servings>100){setToast('Add ingredients, recipe name, and valid yield.');return;}
    const r:SavedRecipe={id:uid(),name:recipeName.trim().slice(0,100),yieldServings:servings,ingredients:[...recipeDraft],createdAt:Date.now()};
    setData(d=>({...d,recipes:[r,...d.recipes]}));
    setRecipeDraft([]);setRecipeName('');setRecipeYield('2');setRecipeOpen(false);setToast('Recipe saved — log it from your saved recipes');
  };
  const logSavedRecipe=(recipe:SavedRecipe)=>{
    const values=recipeNutrition(recipe.ingredients);const fraction=1/recipe.yieldServings;
    const food:FoodLog={id:`recipe:${recipe.id}`,logId:uid(),meal,date:diaryDate,loggedAt:Date.now(),source:'Recipe',name:recipe.name,detail:'Homemade recipe',portionLabel:`1 of ${recipe.yieldServings} recipe servings`,servings:1,
      calories:values.calories*fraction,protein:values.protein*fraction,carbs:values.carbs*fraction,fat:values.fat*fraction,nutrients:scaledNutrients(values.nutrients,fraction)};
    setData(d=>({...d,foods:[...d.foods,food]}));setToast(`${recipe.name} logged in ${meal}`);
  };
  const deleteRecipe=(id:string)=>{
    if(!window.confirm('Delete this saved recipe? Previously logged portions will remain.'))return;
    setData(d=>({...d,recipes:d.recipes.filter(r=>r.id!==id)}));
  };
  const importStepsCsv=async(file:File|undefined)=>{
    if(!file)return;
    if(file.size>1_000_000){setToast('Step CSV must be under 1 MB');return;}
    const rows=(await file.text()).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const records:Record<string,number>={};
    for(const row of rows.slice(0,400)){
      const [date,steps]=row.split(',').map(v=>v.trim().replace(/^"|"$/g,''));
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||dateKey(new Date(`${date}T12:00:00`))!==date||!/^\d+$/.test(steps))continue;
      const count=Number(steps);if(count<=100000 && date<=today)records[date]=count;
    }
    const count=Object.keys(records).length;
    if(!count){setToast('CSV must contain date,steps rows (YYYY-MM-DD,integer).');return;}
    if(!window.confirm(`Import ${count} days of step totals? Matching dates will be replaced.`))return;
    setData(d=>({...d,steps:{...d.steps,...records},stepSources:{...d.stepSources,...Object.fromEntries(Object.keys(records).map(k=>[k,'csv' as const]))}}));
    setToast(`${count} daily step counts imported. This is not automatic HealthKit sync.`);
  };
  const removeFood = (logId: string) => setData(d => ({ ...d, foods: d.foods.filter(f => f.logId !== logId) }));
  const removeWorkout = (id: string) => setData(d => ({ ...d, workouts: d.workouts.filter(w => w.id !== id) }));
  const clearData = () => {
    if (!window.confirm("Delete all ForgeFit data, goals, routines, and fasting history on this browser? This cannot be undone.")) return;
    window.localStorage.removeItem("forgefit:fasting:v1"); window.localStorage.removeItem("forgefit:routines:v1");
    if (healthAvailable) void disconnectHealth();
    setData(INITIAL_STORE); setActivityInput(DEFAULT_ACTIVITY_PREFS); setStepsInput(""); setToast("Local data cleared");
  };
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (6 - i));
    const key = dateKey(d);
    const foods = data.foods.filter(f => f.date === key);
    return { key, label: d.toLocaleDateString("en-US", { weekday: "short" }), value: sumFoods(foods).calories, hasFood:foods.length>0 };
  });
  const maxGraph = Math.max(todayGoals.calories, ...days.map(d => d.value), 1);
  const microStats=nutrientKeys.map(key=>({key,...NUTRIENTS[key],value:diaryFoods.reduce((sum,f)=>sum+((f.nutrients?.[key]??0)*f.servings),0),covered:diaryFoods.filter(f=>f.nutrients?.[key]!=null).length}));
  const trendDays=Array.from({length:progressRange},(_,i)=>{
    const date=new Date();date.setHours(12,0,0,0);date.setDate(date.getDate()-(progressRange-1-i));
    const key=dateKey(date);const food=data.foods.filter(f=>f.date===key);const values=sumFoods(food);
    return {key,label:date.toLocaleDateString('en-US',{month:'short',day:'numeric'}),logged:food.length>0,...values,steps:data.steps[key],water:data.water.filter(w=>w.date===key).reduce((a,w)=>a+w.amountOz,0)};
  });
  const trackedDays=trendDays.filter(d=>d.logged);
  const avgOf=(field:'calories'|'protein')=>trackedDays.length?trackedDays.reduce((a,d)=>a+d[field],0)/trackedDays.length:0;
  const trackedStepDays=trendDays.filter(d=>d.steps!=null);
  const stepAverage=trackedStepDays.length?trackedStepDays.reduce((a,d)=>a+d.steps,0)/trackedStepDays.length:0;
  const weightsInRange=data.weights.filter(w=>w.date>=trendDays[0].key).sort((a,b)=>a.date.localeCompare(b.date)||a.loggedAt-b.loggedAt);
  const weightDelta=weightsInRange.length>=2?weightsInRange[weightsInRange.length-1].weight-weightsInRange[0].weight:null;
  const trendBuckets=Array.from({length:Math.ceil(trendDays.length/(progressRange===7?1:7))},(_,i)=>{
    const batch=trendDays.slice(i*(progressRange===7?1:7),(i+1)*(progressRange===7?1:7));
    const logged=batch.filter(d=>d.logged);
    return {label:batch[0].label,value:logged.length?logged.reduce((a,d)=>a+d.calories,0)/logged.length:0,logged:logged.length};
  });
  const trendMax=Math.max(todayGoals.calories,...trendBuckets.map(x=>x.value),1);
  const activityDays = days.map(d => ({
    ...d,
    steps: finite(Number(data.steps[d.key] ?? 0)),
    water: data.water.filter(w => w.date === d.key).reduce((total, w) => total + finite(w.amountOz), 0),
  }));
  const maxSteps = Math.max(data.activityPrefs.stepGoal, ...activityDays.map(d => d.steps), 1);
  return <div className="app-shell">
    <aside className="sidebar">
      <Brand />
      <div className="side-group-label">YOUR SPACE</div>
      <nav className="side-nav" aria-label="Main navigation">
        {NAV.map(({ id, icon: Icon, label }) => <button key={id} type="button" onClick={() => go(id)} className={`side-link ${screen === id ? "selected" : ""}`} aria-current={screen === id ? "page" : undefined}><Icon size={19} />{label}{screen === id && <span className="side-dot" />}</button>)}
      </nav>
      <div className="sidebar-bottom"><span className="soft-icon"><ShieldCheck size={19} /></span><div><strong>Your space, your pace.</strong><small>Stored locally on this device.</small></div></div>
    </aside>

    <div className="main-column">
      <header className="topbar"><div className="mobile-brand"><Brand /></div><div className="top-location"><span className="live-dot" /> Personal fitness dashboard</div><div className="topbar-actions"><Pill kind="teal"><Activity size={13} /> ForgeFit v0.4</Pill><button className="circle-button" title="Settings" aria-label="Settings" onClick={() => go("settings")}><Settings size={18}/></button></div></header>
      <main className="main-content" ref={mainRef} tabIndex={-1}>
        <div key={screen} className="page-enter">
          {screen !== "home" && <button type="button" className="back-link" onClick={goBack}><ChevronLeft size={19} aria-hidden="true"/> Back</button>}

          {screen === "home" && <>
            <section className="welcome ff-today-heading"><div>
              <time dateTime={today}>{new Date().toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric"})}</time>
              <h1>Today at a glance</h1>
            </div></section>
            <section className="dashboard-grid ff-glance-grid">
              <div className="panel nutrition-panel ff-glance">
                <div className="ff-glance-heading"><h2>Calorie balance</h2><Pill>kcal</Pill></div>
                <div className="ff-balance-row">
                  <Ring value={netCalories} total={todayGoals.calories} title={n(Math.abs(Math.round(remaining)))} subtitle={remaining < 0 ? "kcal over goal" : "kcal left today"}/>
                  <dl className="ff-glance-totals">
                    <div><dt>Eaten today</dt><dd>{n(totals.calories)} <small>kcal</small></dd></div>
                    <div><dt>Daily goal</dt><dd>{n(todayGoals.calories)} <small>kcal</small></dd></div>
                    {(creditedWorkoutCalories+creditedStepCalories)>0&&<div><dt>Activity credit</dt><dd>−{n(creditedWorkoutCalories+creditedStepCalories)} <small>kcal</small></dd></div>}
                  </dl>
                </div>
                {(creditedWorkoutCalories+creditedStepCalories)>0&&<p className="ff-glance-note">Net: {n(netCalories)} kcal after activity credit.</p>}
                <div className="metrics-grid"><MetricBar label="Protein" current={totals.protein} goal={todayGoals.protein} color="var(--teal)"/><MetricBar label="Carbs" current={totals.carbs} goal={todayGoals.carbs} color="var(--teal)"/><MetricBar label="Fat" current={totals.fat} goal={todayGoals.fat} color="var(--lavender)"/></div>
                {data.nutritionPrefs.dashboard!=="macros"&&<div className="notice"><Info size={17}/><span>{(data.nutritionPrefs.dashboard==="heart"?["fiber","sodium"]:["fiber","sugar"]).map(key=>{const nutrient=key as keyof Nutrients;const logged=todayFoods.filter(f=>f.nutrients?.[nutrient]!=null);const total=logged.reduce((sum,f)=>sum+(f.nutrients?.[nutrient]??0)*f.servings,0);return `${NUTRIENTS[nutrient].label}: ${logged.length?`${n(total,1)} ${NUTRIENTS[nutrient].unit} (${logged.length}/${todayFoods.length} foods)`:"not available"}`;}).join(" · ")}</span></div>}
              </div>
              <div className="panel quick-panel"><div className="panel-heading"><div><span className="panel-overline">KEEP IT MOVING</span><h2>Quick actions</h2></div><span className="icon-square orange-bg"><Target size={19}/></span></div>
                <button className="action-tile" onClick={() => go("food")}><span className="action-icon teal-bg"><UtensilsCrossed size={21}/></span><span><strong>Log a meal</strong><small>Track what fuels you</small></span><ChevronRight className="tile-chevron" size={19}/></button>
                <button className="action-tile" onClick={() => go("train")}><span className="action-icon orange-bg"><Dumbbell size={21}/></span><span><strong>Log a workout</strong><small>Record your training</small></span><ChevronRight className="tile-chevron" size={19}/></button>
                <button className="action-tile" onClick={() => go("activity")}><span className="action-icon teal-bg"><Droplets size={21}/></span><span><strong>Water & steps</strong><small>Hydration and walking</small></span><ChevronRight className="tile-chevron" size={19}/></button>
                <button className="action-tile" onClick={() => go("coach")}><span className="action-icon violet-bg"><Sparkles size={21}/></span><span><strong>Meal coach</strong><small>What should I eat?</small></span><ChevronRight className="tile-chevron" size={19}/></button>
                <button className="action-tile" onClick={() => go("progress")}><span className="action-icon violet-bg"><TrendingUp size={21}/></span><span><strong>Check progress</strong><small>See how far you've come</small></span><ChevronRight className="tile-chevron" size={19}/></button>
              </div>
            </section>
            <section className="ff-activity-summary" aria-labelledby="today-activity-title">
              <div className="ff-activity-title"><h2 id="today-activity-title">Today’s activity</h2><button className="ff-heading-link" type="button" onClick={()=>go("activity")}>Activity <ChevronRight size={16}/></button></div>
              <div className="mini-grid">
              <div className="stat-panel"><div className="stat-icon teal-bg"><UtensilsCrossed size={20}/></div><div><span>Meals logged today</span><strong>{todayFoods.length}</strong></div><ArrowUpRight size={17} className="soft-arrow"/></div>
              <div className="stat-panel"><div className="stat-icon orange-bg"><Dumbbell size={20}/></div><div><span>Exercises logged today</span><strong>{todayWorkouts.length}</strong></div><ArrowUpRight size={17} className="soft-arrow"/></div>
              <div className="stat-panel"><div className="stat-icon teal-bg"><Droplets size={20}/></div><div><span>Water today</span><strong>{n(todayWaterOz, 1)} <small>oz</small></strong></div><ArrowUpRight size={17} className="soft-arrow"/></div>
              <div className="stat-panel"><div className="stat-icon orange-bg"><Footprints size={20}/></div><div><span>Steps today</span><strong>{n(todaySteps)}</strong></div><ArrowUpRight size={17} className="soft-arrow"/></div>
              <div className="stat-panel"><div className="stat-icon violet-bg"><Scale size={20}/></div><div><span>Latest body weight</span><strong>{latestWeight ? `${n(latestWeight.weight, 1)} lb` : "—"}</strong></div><ArrowUpRight size={17} className="soft-arrow"/></div>
              </div>
            </section>
            <div className="notice"><Info size={17}/><span>Entries stay on this device. Apple Health step import requires the signed iPhone app.</span></div>
          </>}

          {screen === "food" && <>
            <section className="page-heading"><div><div className="eyebrow">FUEL THE WORK</div><h1>Food <span>diary.</span></h1><p>Search real foods, scan barcodes, and log accurate portions.</p></div><Pill kind="teal">{n(diaryTotals.calories)} kcal logged</Pill></section>
            <section className="two-col-layout">
              <div className="panel diary-panel"><SectionHeader title="Your food diary" action={<button type="button" className="button button-primary ff-find-food" onClick={() => foodSearchRef.current?.focus()}><Plus size={17}/> Find food</button>}/>
              <div className="field-row"><label className="field"><span>Add to meal</span><select value={meal} onChange={e=>setMeal(e.target.value as Meal)}>{MEALS.map(m=><option key={m}>{m}</option>)}</select></label><label className="field"><span>Diary date</span><input type="date" value={diaryDate} onChange={e=>setDiaryDate(e.target.value || today)}/></label></div>
              <div className="diary-summary"><strong>{n(diaryTotals.calories)} <small>kcal</small></strong><span>{n(diaryTotals.protein)}g protein · {n(diaryTotals.carbs)}g carbs · {n(diaryTotals.fat)}g fat</span></div>
              {data.nutritionPrefs.netCarbs&&<p className="tiny-muted">Estimated net carbs: {diaryFoods.length>dayNetCarbs.missingFiber?`${n(dayNetCarbs.grams,1)} g`:"not available"}. {dayNetCarbs.missingFiber>0?`Excludes ${dayNetCarbs.missingFiber} entries without verified total carbs and fiber. `:""}{dayNetCarbs.missingAlcohol>0?"Some sugar-alcohol values are unavailable.":""}</p>}
              <div className="food-tool-row"><button type="button" className="button button-outline" onClick={()=>setFastMacroOpen(true)}><Plus size={17}/> Quick add macros</button></div>
              {MEALS.map(m=>{
                const logs=diaryFoods.filter(f=>f.meal===m), totals=sumFoods(logs), target=data.nutritionPrefs.meals[m];
                return <div className="meal-group" key={m}>
                  <div className="meal-heading"><strong>{m}</strong><span>{n(totals.calories)}{target?` / ${n(target)}`:""} kcal</span></div>
                  {!!logs.length&&<p className="tiny-muted">{n(totals.protein,1)} g protein · {n(totals.carbs,1)} g carbs · {n(totals.fat,1)} g fat</p>}
                  {logs.length ? logs.map(f=><div className="logged-food" key={f.logId}>
                    <span className="log-initial">{f.name.charAt(0)}</span><div className="food-info"><strong>{f.name}</strong><small>{f.portionLabel||f.detail} · {n(f.calories*f.servings)} kcal</small>
                    <label className="ff-food-time"><span>Time eaten</span><input aria-label={'Time eaten for '+f.name} type="time" value={f.eatenAt??''} onChange={e=>{const time=e.target.value;setData(d=>({...d,foods:d.foods.map(row=>row.logId===f.logId?{...row,eatenAt:time||undefined}:row)}));}}/></label>
                    </div><button className="ff-heart" type="button" onClick={()=>toggleFavorite(f.id)} aria-label={`Favorite ${f.name}`} aria-pressed={data.favoriteIds.includes(f.id)}><Heart size={16} fill={data.favoriteIds.includes(f.id)?'currentColor':'none'}/></button><button type="button" className="circle-button" aria-label={'Remove '+f.name} onClick={()=>removeFood(f.logId)}><Trash2 size={16}/></button>
                  </div>) : <p className="tiny-muted">Nothing logged yet.</p>}
                </div>;
              })}
            </div>
              <div className="panel">
              <SectionHeader title="Search the food databases" description="Packaged food from Open Food Facts and USDA. Manual lookup to respect API rate limits." action={<Pill>Live + fallback</Pill>}/>
              <form onSubmit={searchCatalog} className="search-line"><div className="input-with-icon"><Search size={19}/><input value={search} onChange={e=>{setSearch(e.target.value);setSearchHasRun(false)}} placeholder="Search branded foods, eggs, rice…" aria-label="Search food databases" ref={foodSearchRef}/></div><button className="button button-primary" disabled={foodLoading} type="submit"><Search size={16}/>{foodLoading?'Searching…':'Search'}</button></form>
              <div className="food-tool-row"><button type="button" className="button button-outline" onClick={()=>setScannerOpen(true)}><Camera size={17}/> Scan barcode</button><button type="button" className="button button-outline" onClick={()=>{setCatalogResults(STARTER_FOODS);setSearchHasRun(false);setCatalogNotice('Showing local starter foods.');setSearch('')}}>Sample foods</button></div>
              <VoiceFoodSearch onSearch={query=>{setSearch(query);void searchCatalog(undefined,query);}}/>
              <p className="tiny-muted food-notice" role="status">{catalogNotice}</p>
              <div className="ff-quick" aria-label="Fast food logging">
                <div className="ff-between"><strong>Quick log</strong><div className="ff-tabs"><button type="button" className={quickList==='recent'?'ff-selected':''} onClick={()=>setQuickList('recent')}>Recent</button><button type="button" className={quickList==='favorites'?'ff-selected':''} onClick={()=>setQuickList('favorites')}>Favorites</button></div></div>
                <div className="ff-quick-list">{quickFoods.length ? quickFoods.map(f=><div key={f.id} className="ff-quick-row"><button className="ff-heart" onClick={()=>toggleFavorite(f.id)} title={data.favoriteIds.includes(f.id)?'Remove favorite':'Save favorite'} aria-label={`Favorite ${f.name}`}><Heart size={16} fill={data.favoriteIds.includes(f.id)?'currentColor':'none'}/></button><div className="food-info"><strong>{f.name}</strong><small>{f.portionLabel || f.detail} · {n(f.calories)} kcal</small></div><button type="button" className="button button-outline ff-small" onClick={()=>logAgain(f)}><Plus size={15}/> Log</button></div>) : <p className="tiny-muted">{quickList==='favorites'?'Tap a heart beside a logged food to save a favorite.':'Recently logged foods will appear here.'}</p>}</div>
                <button type="button" className="button button-outline full" onClick={copyPreviousMeal}><Copy size={16}/> Copy yesterday’s {meal.toLowerCase()}</button>
              </div>
              {recipeOpen && <p className="ff-helper"><BookOpen size={16}/> Recipe mode active: choose portions below to add ingredients to your recipe (not your diary).</p>}
              <div className="food-results">{filteredFoods.length ? filteredFoods.map(food=><div className="food-result" key={food.id}><span className="food-avatar"><Leaf size={19}/></span><div className="food-info"><strong>{food.name}</strong><small>{food.brand ? food.brand+' · ':''}{food.source} · {n(food.kcal100)} kcal / 100 g</small></div><button className="add-square" onClick={()=>selectCatalogFood(food,recipeOpen?'recipe':'diary')} aria-label={`Choose portion of ${food.name}`} title="Choose serving size"><Plus size={20}/></button></div>) : <Empty icon={Search} heading="No complete nutrition entry found" text="Try a broader name, another barcode, or create a custom food from its label."/>}</div>
              <button className="button button-outline full" onClick={()=>setShowCustom(true)}><Plus size={17}/> Create custom food</button>
              <p className="tiny-muted food-disclaimer">Community-submitted and public database values can be missing or wrong. Always check the product label. Cup/piece conversions appear only when a food has a known weight for that measure.</p>
            </div>
            </section>
            <section className="panel ff-block">
              <SectionHeader title="Saved meals & recipe builder" description="Build from exact food portions; log one serving anytime." action={<button className="button button-outline" onClick={()=>setRecipeOpen(v=>!v)}><BookOpen size={16}/>{recipeOpen?'Close builder':'Create recipe'}</button>}/>
              {recipeOpen && <form onSubmit={saveRecipe} className="ff-recipe-form"><div className="settings-fields"><label className="field"><span>Recipe name</span><input required maxLength={100} value={recipeName} onChange={e=>setRecipeName(e.target.value)} placeholder="Chicken rice bowl"/></label><label className="field"><span>Total servings yielded</span><input required type="number" min="1" max="100" step="1" value={recipeYield} onChange={e=>setRecipeYield(e.target.value)}/></label></div><p className="tiny-muted">Search foods above and tap + to add each measured ingredient. Each saved serving gets 1 / yield of total nutrition.</p>{recipeDraft.length ? <div className="ff-recipe-items">{recipeDraft.map((item,i)=><div className="ff-quick-row" key={`${item.id}:${i}`}><span className="food-info"><strong>{item.name}</strong><small>{n(item.grams,1)}g · {n(item.calories)} kcal</small></span><button type="button" className="delete-button" aria-label={`Remove ${item.name} ingredient`} onClick={()=>setRecipeDraft(d=>d.filter((_,j)=>j!==i))}><Trash2 size={16}/></button></div>)}<div className="ff-between"><strong>Total recipe: {n(recipeNutrition(recipeDraft).calories)} kcal</strong><span>{n(recipeNutrition(recipeDraft).protein)}g protein</span></div></div>:<p className="ff-helper">No ingredients yet. Use the food search above.</p>}<button disabled={!recipeDraft.length} type="submit" className="button button-primary"><Check size={16}/> Save measured recipe</button></form>}
              {data.recipes.length ? <div className="ff-recipe-list">{data.recipes.map(r=>{const info=recipeNutrition(r.ingredients);return <div className="ff-recipe-card" key={r.id}><div><strong>{r.name}</strong><small>{r.ingredients.length} ingredients · {r.yieldServings} servings · {n(info.calories/r.yieldServings)} kcal & {n(info.protein/r.yieldServings)}g protein per serving</small></div><div className="ff-row"><button className="button button-outline ff-small" onClick={()=>logSavedRecipe(r)}><Plus size={15}/> Log serving</button><button className="delete-button" onClick={()=>deleteRecipe(r.id)} aria-label={`Delete recipe ${r.name}`}><Trash2 size={16}/></button></div></div>})}</div>:<p className="tiny-muted">No saved recipes yet. Build one using foods from the search catalog.</p>}
            </section>
            <section className="panel ff-block"><SectionHeader title="Micronutrients" description={`Nutrients for ${diaryDate}, where your food database provides values.`}/><div className="ff-micro-grid">{microStats.map(m=><div className="ff-micro" key={m.key}><span>{m.label}</span><strong>{m.covered>0?`${n(m.value,1)} ${m.unit}`:'Not available'}</strong><small>{m.covered} of {diaryFoods.length} logged foods have data</small></div>)}</div><p className="tiny-muted">Missing values do not mean zero consumed. Totals are partial whenever coverage is less than the number of foods logged. Starter and custom foods may have incomplete nutrient details.</p></section>
          </>}

          {screen === "train" && <>
            <section className="page-heading"><div><div className="eyebrow">SHOW UP STRONGER</div><h1>Train with <span>purpose.</span></h1><p>Track sets, reps, and weight as you go.</p></div><Pill kind="orange">{todayWorkouts.length} exercises today</Pill></section>
            <div className="two-col-layout"><section className="panel"><SectionHeader title="Log an exercise" description="Record one exercise at a time."/><form onSubmit={addWorkout} className="workout-form"><label className="field"><span>Exercise name</span><input required value={workout.exercise} onChange={e => setWorkout(w => ({ ...w, exercise: e.target.value }))} placeholder="e.g. Bench press" maxLength={80}/></label><div className="triple-fields"><label className="field"><span>Sets</span><input required type="number" min="1" max="100" step="1" value={workout.sets} onChange={e => setWorkout(w => ({ ...w, sets: e.target.value }))}/></label><label className="field"><span>Reps</span><input required type="number" min="1" max="1000" step="1" value={workout.reps} onChange={e => setWorkout(w => ({ ...w, reps: e.target.value }))}/></label><label className="field"><span>Weight (lb)</span><input required type="number" min="0" max="10000" step="0.5" value={workout.weight} onChange={e => setWorkout(w => ({ ...w, weight: e.target.value }))}/></label></div><button className="button button-primary full" type="submit"><Plus size={18}/> Add exercise</button></form><div className="tips-card"><Dumbbell size={18}/><span>Enter <strong>0 lb</strong> for bodyweight exercises. Exercises are recorded as completed sets.</span></div></section>
            <section className="panel"><SectionHeader title="Workout history" description="Your most recently logged exercises." action={<Pill>{data.workouts.length} total</Pill>}/>{data.workouts.length ? <div className="history-list">{[...data.workouts].sort((a,b) => b.loggedAt - a.loggedAt).map(w => <div className="history-item" key={w.id}><div className="history-icon"><Dumbbell size={18}/></div><div><strong>{w.exercise}</strong><small>{w.cardioCalories != null ? `Cardio · ${n(w.cardioCalories)} kcal estimated` : `${w.sets} sets × ${w.reps} reps · ${n(w.weight,1)} lb`}</small><small>{w.date === today ? "Today" : w.date}</small></div><button className="delete-button" onClick={() => removeWorkout(w.id)} aria-label={`Delete ${w.exercise}`}><Trash2 size={17}/></button></div>)}</div> : <Empty icon={Dumbbell} heading="Your training starts here" text="Log your first exercise to start building a workout history."/>}</section></div>
            <section className="panel ff-block">
              <SectionHeader title="Log cardio" description="Record a workout and optionally enter an estimated calorie burn from your device. It won't affect nutrition unless you opt in in Settings."/>
              <form className="custom-form" onSubmit={e=>{e.preventDefault();const fd=new FormData(e.currentTarget);const exercise=String(fd.get("exercise")??"").trim();if(!exercise)return;
                const c=Number(fd.get("calories")||0);setData(d=>({...d,workouts:[...d.workouts,{id:uid(),exercise,sets:0,reps:0,weight:0,date:today,loggedAt:Date.now(),cardioCalories:c}]}));e.currentTarget.reset();setToast("Cardio activity logged");}}>
                <div className="settings-fields"><label className="field"><span>Cardio activity</span><input name="exercise" required maxLength={80} placeholder="e.g. Cycling"/></label><label className="field"><span>Estimated calories burned (optional)</span><input name="calories" type="number" min="0" max="5000" step="1"/></label></div><button className="button button-primary" type="submit">Log cardio</button>
              </form>
            </section>
            <WorkoutRoutines onLog={exercises=>{const loggedAt=Date.now();setData(d=>({...d,workouts:[...d.workouts,...exercises.map(ex=>({...ex,id:uid(),date:today,loggedAt}))]}));setToast("Workout saved");}}/>
          </>}

          {screen === "activity" && <>
            <section className="page-heading"><div><div className="eyebrow">EVERY DROP, EVERY STEP</div><h1>Daily <span>activity.</span></h1><p>Track your hydration and walking in one place.</p></div><Pill kind="teal"><Activity size={13}/> Today</Pill></section>
            <section className="activity-top-grid">
              <div className="panel activity-panel">
                <div className="panel-heading"><div><span className="panel-overline">STAY HYDRATED</span><h2>Water tracker</h2></div><span className="icon-square teal-bg"><Droplets size={19}/></span></div>
                <div className="activity-metric"><strong>{n(todayWaterOz, 1)} <small>fl oz</small></strong><span>{waterMl(todayWaterOz).toLocaleString("en-US")} mL drank today</span></div>
                <div className="activity-progress"><div style={{width: `${Math.min(100, todayWaterOz / data.activityPrefs.waterOz * 100)}%`}}/></div>
                <div className="activity-goal-row"><span>{n(Math.round(todayWaterOz / data.activityPrefs.waterOz * 100))}% of daily goal</span><strong>{n(data.activityPrefs.waterOz, 1)} fl oz goal</strong></div>
                <div className="quick-add-row"><button onClick={() => addWater(8)} type="button"><Plus size={14}/> 8 oz</button><button onClick={() => addWater(12)} type="button"><Plus size={14}/> 12 oz</button><button onClick={() => addWater(16.9)} type="button"><Plus size={14}/> 16.9 oz</button></div>
                <form onSubmit={addCustomWater} className="activity-entry"><label className="field"><span>Custom amount (fl oz)</span><input required min="0.1" max="128" step="0.1" type="number" value={waterInput} onChange={e => setWaterInput(e.target.value)}/></label><button type="submit" className="button button-primary"><Plus size={17}/> Add water</button></form>
                <div className="activity-log"><div className="meal-heading"><strong>Today's drinks</strong><span>{todayWaterLogs.length} entries</span></div>{todayWaterLogs.length ? [...todayWaterLogs].sort((a,b) => b.loggedAt - a.loggedAt).map(w => <div key={w.id} className="activity-log-item"><Droplets size={16}/><span>{n(w.amountOz, 1)} fl oz · {n(waterMl(w.amountOz))} mL</span><button className="delete-button" onClick={() => deleteWater(w.id)} aria-label={`Remove ${n(w.amountOz, 1)} fl oz water`}><Trash2 size={16}/></button></div>) : <p className="tiny-muted activity-empty">No water logged today. Tap a quick-add amount to start.</p>}</div>
              </div>
              <div className="panel activity-panel">
                <div className="panel-heading"><div><span className="panel-overline">KEEP WALKING</span><h2>Step tracker</h2></div><span className="icon-square orange-bg"><Footprints size={19}/></span></div>
                <div className="activity-metric"><strong>{n(todaySteps)} <small>steps</small></strong><span>Today's total · {data.stepSources[today] === 'healthkit' ? 'Apple Health' : data.stepSources[today] === 'csv' ? 'CSV import' : data.stepSources[today] === 'manual' ? 'Manual entry' : 'No source yet'}</span></div>
                <div className="activity-progress orange-progress"><div style={{width: `${Math.min(100, todaySteps / data.activityPrefs.stepGoal * 100)}%`}}/></div>
                <div className="activity-goal-row"><span>{n(Math.round(todaySteps / data.activityPrefs.stepGoal * 100))}% of daily goal</span><strong>{n(data.activityPrefs.stepGoal)} step goal</strong></div>
                <div className="step-burn"><div className="step-burn-icon"><Flame size={20}/></div><div><span>Estimated extra walking burn</span><strong>{canEstimateSteps ? `~${n(stepCalories)} kcal` : "Add body weight to estimate"}</strong><small>{data.activityPrefs.creditStepCalories ? "Applied to your net calorie balance" : "Not applied to your calorie balance"}</small></div></div>
                                 <div className="ff-health-connections" aria-label="Phone health connections">
                   <div className="ff-between"><strong><HeartPulse size={18}/> Phone health connections</strong><Pill kind={healthAvailable ? 'teal' : 'orange'}>{healthAvailable ? 'Native bridge available' : 'Native app required'}</Pill></div>
                   <div className="ff-health-provider"><div><strong><Smartphone size={16}/> Apple Health · iPhone</strong><p className="tiny-muted">Import up to seven days of step totals on demand. Manual and CSV entries won’t be replaced. Step totals stay on this device.</p></div>
                     {healthAvailable ? <div className="ff-health-actions">
                       {healthSession
                         ? <button className="button button-primary" type="button" disabled={healthBusy} onClick={()=>{void syncAppleHealth(false);}}><RefreshCw size={16}/>{healthBusy?"Working…":"Import recent steps"}</button>
                         : <button className="button button-primary" type="button" disabled={healthBusy} onClick={()=>{void syncAppleHealth(true);}}><Heart size={16}/>{healthBusy?"Working…":"Connect Apple Health"}</button>}
                       {healthSession && <button className="button button-outline" type="button" onClick={()=>{void disconnectHealth();}}>Disconnect</button>}
                     </div> : <p className="tiny-muted ff-health-explainer">Direct import isn’t available in Safari or a Home Screen web app. Open the signed ForgeFit iPhone app, or use manual entry or CSV below.</p>}
                   </div>
                   <div className="ff-health-provider"><strong><Smartphone size={16}/> Health Connect · Android</strong><p className="tiny-muted">Android Health Connect access will require a separate native Android integration. It is not active in this web release.</p></div>
                   {data.healthSync.lastSync && <p className="tiny-muted">Last successful Apple Health import: {new Date(data.healthSync.lastSync).toLocaleString()}.</p>}
                   {healthNotice && <p className="ff-health-message" role="status">{healthNotice}</p>}
                 </div>
<div className="ff-health-import"><div className="ff-between"><strong><Upload size={16}/> Import step totals from CSV</strong><Pill>Manual import</Pill></div><p className="tiny-muted">Optional CSV with columns <code>date,steps</code> (example: <code>2026-10-20,8250</code>). This can import daily totals exported from another app. It does not connect to Apple Health or sync automatically.</p><label className="button button-outline ff-file-label">Choose CSV<input type="file" accept=".csv,text/csv" onChange={e=>{void importStepsCsv(e.target.files?.[0]);e.target.value='';}}/></label><p className="tiny-muted">Apple Health automatic sync requires a native iPhone app and permission. Source today: {data.stepSources[today]||'manual / not recorded'}.</p></div>
                <div className="step-edit-grid">
                  <form onSubmit={setTodaySteps} className="step-edit-card"><h3>Steps completed today</h3><p>The current number on your watch or phone. This replaces the day's total, NOT your goal.</p><label className="field"><span>Today's completed steps</span><input required type="number" min="0" max="100000" step="1" placeholder={String(todaySteps)} value={stepsInput} onChange={e=>setStepsInput(e.target.value)}/></label><button type="submit" className="button button-primary full"><Check size={17}/> Save steps walked</button></form>
                  <form onSubmit={setStepGoal} className="step-edit-card"><h3>Daily step GOAL</h3><p>Your target. Saving it does not count as completed steps.</p><label className="field"><span>Goal steps per day</span><input required type="number" min="1" max="100000" step="1" value={activityInput.stepGoal} onChange={e=>setActivityInput(v=>({...v,stepGoal:Number(e.target.value)}))}/></label><button type="submit" className="button button-outline full"><Target size={17}/> Save step goal</button></form>
                </div>
                <p className="tiny-muted activity-help">Or add to the number you've already walked:</p><div className="quick-add-row"><button onClick={()=>incrementSteps(500)} type="button"><Plus size={14}/> 500</button><button onClick={()=>incrementSteps(1000)} type="button"><Plus size={14}/> 1,000</button><button onClick={()=>incrementSteps(2000)} type="button"><Plus size={14}/> 2,000</button></div>
                <form onSubmit={saveWalkingWeight} className="walking-weight-box"><label className="field"><span>Body weight for walking calories (lb)</span><input required type="number" min="1" max="1500" step="0.1" placeholder="Enter weight to calculate burn" value={activityInput.bodyWeightLb || ''} onChange={e=>setActivityInput(v=>({...v,bodyWeightLb:Number(e.target.value)}))}/></label><button type="submit" className="button button-outline"><Check size={17}/> Save weight</button><p className="tiny-muted">{latestWeight ? `If you leave this blank, the latest Progress weigh-in (${n(latestWeight.weight,1)} lb) is used. `:''}Walking credit: {canEstimateSteps ? `${n(creditedStepCalories)} kcal`:'weight needed'}. Home balance updates automatically. Turn calorie credits on/off in Settings.</p></form>
                <div className="step-balance-preview"><span>Food today <b>{n(totals.calories)} kcal</b></span><span>Walking credit <b>−{n(creditedStepCalories)} kcal</b></span><strong>Net today <b>{n(netCalories)} kcal</b></strong></div>
              </div>
            </section>
            <div className="notice"><Info size={17}/><span>Calorie estimates depend on weight and assume moderate, level walking. They are not measured calories. If your calorie goal already accounts for your usual walking, applying these credits may double count activity. You can disable credits in Settings.</span></div>
            <FastingTracker/>
          </>}

          {screen === "coach" && <>
            <section className="page-heading"><div><div className="eyebrow">MAKE MEALS EASIER</div><h1>ForgeFit <span>meal coach.</span></h1><p>Ask for meal ideas built around your remaining nutrition goals and preferences.</p></div><Pill kind="teal"><Sparkles size={13}/> Personalized</Pill></section>
            <section className="two-col-layout"><div className="panel">
              <SectionHeader title="What should I make?" description="Uses your food diary totals and goals; no personal information is needed to get ideas."/>
              <div className="coach-context"><div><span>Calories left</span><strong>{n(Math.max(0,remaining))}</strong></div><div><span>Protein left</span><strong>{n(Math.max(0,todayGoals.protein-totals.protein))} g</strong></div><div><span>Meals logged</span><strong>{todayFoods.length}</strong></div></div>
              <form onSubmit={askCoach} className="coach-form"><div className="settings-fields"><label className="field"><span>Meal</span><select value={coachMeal} onChange={e=>setCoachMeal(e.target.value as Meal)}>{MEALS.map(m=><option key={m}>{m}</option>)}</select></label><label className="field"><span>Dietary preference</span><select value={coachDiet} onChange={e=>setCoachDiet(e.target.value)}>{['None','Vegetarian','Vegan','Dairy-free'].map(v=><option key={v}>{v}</option>)}</select></label></div><label className="field"><span>Ingredients on hand (comma-separated; only these will be used)</span><input value={coachIngredients} maxLength={300} onChange={e=>setCoachIngredients(e.target.value)} placeholder="Chicken, rice, broccoli…"/></label><label className="field"><span>Exclude / avoid these foods (comma-separated)</span><input value={coachAvoid} maxLength={200} onChange={e=>setCoachAvoid(e.target.value)} placeholder="Peanuts, dairy, mushrooms…"/><small className="tiny-muted">Recipe filters are not an allergy-safety guarantee; always check ingredients.</small></label><label className="field"><span>Ask your coach</span><textarea required rows={4} maxLength={500} value={coachQuestion} onChange={e=>setCoachQuestion(e.target.value)} placeholder="What can I make for dinner that's high protein?"/></label><ActionButton type="submit" disabled={coachLoading} variant="primary" fullWidth><Sparkles size={18}/>{coachLoading?'Building ideas…':'Get meal ideas'}</ActionButton></form>
            </div><div className="panel coach-answer"><SectionHeader title="Your meal ideas" description="Suggestions update when you submit a new question." action={coachMode?<Pill kind={coachMode==='ai'?'teal':'orange'}>{coachMode==='ai'?'AI-powered':'Built-in smart coach'}</Pill>:undefined}/>
              {coachAnswer ? <div className="coach-response">{coachAnswer.split(/\n/).map((line,i)=><p key={i}>{line.split(/(\*\*[^*]+\*\*)/g).map((part,j)=>part.startsWith('**')&&part.endsWith('**')?<strong key={j}>{part.slice(2,-2)}</strong>:<span key={j}>{part}</span>)}</p>)}</div> : <Empty icon={Sparkles} heading="A meal idea for your goals" text="Tell ForgeFit what you're craving, what ingredients you have, and any dietary preferences."/>}
              {coachNotice && <div className="notice"><Info size={17}/>{coachNotice}</div>}
              <div className="notice"><Info size={17}/><span>When you enter ingredients, ForgeFit uses a strict built-in recipe builder so no unlisted core foods appear. With no pantry list, it can offer general meal ideas (or optional paid AI if you configure an API key on the server). Recipe nutrition is not verified: check portions and allergens before logging.</span></div>
            </div></section>
            <section className="panel ff-block">
              <SectionHeader title="Discover recipes" description="Original meal ideas with estimated macros from measured ingredients. Bookmark one to log it later from Food."/>
              <div className="ff-recipe-list">{DISCOVER_RECIPES.map(recipe=>{const macros=recipeNutrition(recipe.ingredients), saved=data.recipes.some(r=>r.id===recipe.id);
                return <article className="ff-recipe-card" key={recipe.id}><div><strong>{recipe.name}</strong><small>{n(macros.calories)} kcal · {n(macros.protein,1)} g protein per serving</small><p>{recipe.instructions}</p>
                  <ul>{recipe.ingredients.map(item=><li key={item.id}>{item.grams} g · {item.name}</li>)}</ul></div>
                <button type="button" className="button button-outline" disabled={saved} onClick={()=>{setData(d=>({...d,recipes:[{...recipe,createdAt:Date.now()},...d.recipes]}));setToast("Recipe bookmarked");}}>{saved?"Bookmarked":"Bookmark recipe"}</button></article>;
              })}</div>
            </section>
          </>}

          {screen === "progress" && <>
            <section className="page-heading"><div><div className="eyebrow">CONSISTENCY COUNTS</div><h1>Every step <span>forward.</span></h1><p>Your activity, nutrition trends, and weigh-ins.</p></div><Pill kind="teal"><TrendingUp size={13}/> 7–90 day insights</Pill></section>
            <section className="panel ff-block"><SectionHeader title="Trend analytics" description="Compare logged nutrition and activity over different periods." action={<div className="ff-tabs">{([7,30,90] as const).map(days=><button key={days} type="button" className={progressRange===days?'ff-selected':''} onClick={()=>setProgressRange(days)}>{days}d</button>)}</div>}/><div className="ff-analytics"><div><small>Days with food logged</small><strong>{trackedDays.length} / {progressRange}</strong></div><div><small>Avg intake / logged day</small><strong>{trackedDays.length?`${n(avgOf('calories'))} kcal`:'—'}</strong></div><div><small>Avg protein / logged day</small><strong>{trackedDays.length?`${n(avgOf('protein'))} g`:'—'}</strong></div><div><small>Avg steps / reported day</small><strong>{trackedStepDays.length?n(stepAverage):'—'}</strong></div><div><small>Weight change / interval</small><strong>{weightDelta==null?'2 weigh-ins needed':`${weightDelta>=0?'+':''}${n(weightDelta,1)} lb`}</strong></div></div><div className="ff-trend-chart" role="img" aria-label={`Food calorie history across ${progressRange} days; bars are averages of recorded days only`}>{trendBuckets.map((b,i)=><div className="ff-trend-col" key={i}><div className="ff-trend-bar-wrap"><div className="ff-trend-bar" style={{height:b.logged?`${Math.max(3,b.value/trendMax*100)}%`:'0%',opacity:b.logged?1:.2}} title={b.logged?`${b.label}: ${n(b.value)} kcal average across ${b.logged} logged day(s)`:`${b.label}: no logs`}/></div><small>{b.label}</small></div>)}</div><p className="tiny-muted">Averages exclude unlogged days. For 30/90 days, bars group roughly one week. Unlogged meals can make calorie averages incomplete; weight change is not a smoothed trend.</p></section>
            <section className="mini-grid progress-mini"><div className="stat-panel"><div className="stat-icon teal-bg"><Flame size={20}/></div><div><span>Total food entries</span><strong>{data.foods.length}</strong></div></div><div className="stat-panel"><div className="stat-icon orange-bg"><Dumbbell size={20}/></div><div><span>Exercises tracked</span><strong>{data.workouts.length}</strong></div></div><div className="stat-panel"><div className="stat-icon violet-bg"><Scale size={20}/></div><div><span>Latest weight</span><strong>{latestWeight ? `${n(latestWeight.weight, 1)} lb` : "—"}</strong></div></div></section>
            <section className="panel activity-history"><SectionHeader title="Activity over the last 7 days" description="Daily steps and water you've entered."/><div className="activity-history-grid"><div><div className="activity-history-head"><strong>Steps</strong><span>Goal {n(data.activityPrefs.stepGoal)} / day</span></div><div className="activity-bars">{activityDays.map(d => <div key={d.key} className="activity-bar-day"><span className="activity-bar" title={`${d.label}: ${n(d.steps)} steps`} style={{height: `${Math.max(2, d.steps / maxSteps * 100)}%`, opacity: d.steps ? 1 : .17 }}/><small>{d.label}</small></div>)}</div></div><div><div className="activity-history-head"><strong>Water</strong><span>Goal {n(data.activityPrefs.waterOz)} oz / day</span></div><div className="activity-bars">{activityDays.map(d => <div key={d.key} className="activity-bar-day"><span className="activity-bar teal-bar" title={`${d.label}: ${n(d.water, 1)} fl oz`} style={{height: `${Math.max(2, d.water / Math.max(data.activityPrefs.waterOz, ...activityDays.map(x => x.water), 1) * 100)}%`, opacity: d.water ? 1 : .17 }}/><small>{d.label}</small></div>)}</div></div></div><p className="tiny-muted">Unlogged days are blank, not necessarily zero activity.</p></section>
            <section className="two-col-layout"><div className="panel chart-panel"><SectionHeader title="Daily calorie intake" description="Intake logged over the past week."/><div className="chart-wrap" aria-hidden="true"><div className="chart-grid"><div className="goal-line" style={{ bottom: `${todayGoals.calories / maxGraph * 100}%` }}><span>Today’s goal</span></div>{days.map((day) => <div className="chart-column" key={day.key}><div className="bar-box"><span className={day.hasFood?"chart-bar":"chart-bar ff-chart-missing"} title={day.hasFood ? `${day.label}: ${n(day.value)} kcal` : `${day.label}: not logged`} style={{ height: day.value ? `${Math.max(3, day.value / maxGraph * 100)}%` : "3px", opacity: day.hasFood ? 1 : .7 }}/></div><span className="chart-label">{day.label}</span></div>)}</div></div><div className="chart-legend"><span><i className="legend-dot"/> Logged calories</span><span><i className="legend-line"/> Daily goal ({n(todayGoals.calories)})</span></div><p className="tiny-muted">A dashed mark means nothing was logged. It does not mean zero calories.</p></div>
            <div className="panel"><SectionHeader title="Body weight" description="Track your trend in pounds."/><form className="weight-form" onSubmit={addWeight}><label className="field"><span>Today's weight (lb)</span><input required type="number" min="1" max="2000" step="0.1" placeholder="e.g. 175.5" value={weightInput} onChange={e => setWeightInput(e.target.value)}/></label><button type="submit" className="button button-primary"><Plus size={17}/> Save</button></form>{data.weights.length ? <div className="weight-history">{[...data.weights].sort((a,b) => b.loggedAt - a.loggedAt).slice(0, 8).map((item, i) => <div key={item.id} className="weight-row"><span><Scale size={15}/> {item.date === today ? "Today" : item.date}</span><strong>{n(item.weight, 1)} lb</strong>{i === 0 && <Pill kind="teal">Latest</Pill>}</div>)}</div> : <Empty icon={Scale} heading="No weigh-ins yet" text="Save your first weight to begin tracking."/>}</div></section>
            <details className="ff-history-summary panel"><summary>Calorie chart values</summary><ul>{days.map(day=><li key={day.key}>{day.label}: {day.hasFood?`${n(day.value)} kcal`:"Not logged"}</li>)}</ul></details>
            <PremiumReports today={today} data={data} calorieGoalForDate={date=>goalsForDay(date,data.goals,data.nutritionPrefs).calories}/>
          </>}

          {screen === "settings" && <>
            <section className="page-heading"><div><div className="eyebrow">MAKE IT YOURS</div><h1>Your <span>settings.</span></h1><p>Personalize nutrition and daily activity goals.</p></div><Pill kind="teal"><ShieldCheck size={13}/> Local mode</Pill></section>
            <div className="two-col-layout">
              <NutritionGoalEditor base={data.goals} prefs={data.nutritionPrefs} onSave={saveNutrition} key={JSON.stringify(data.goals)}/>
              <NutritionDisplaySettings base={data.goals} prefs={data.nutritionPrefs} onSave={saveNutrition}/>
            </div>
            <section className="panel"><SectionHeader title="Your data" description="Important information about this starter app."/><div className="settings-note"><ShieldCheck size={20}/><div><strong>Saved on this browser only</strong><p>Entries are stored in localStorage. There is no login, cloud backup, or cross-device sync in v0.4. Clearing this browser's data will remove your entries.</p></div></div><div className="settings-note"><CircleHelp size={20}/><div><strong>Health sync status</strong><p>Manual and CSV step entry work in the browser. The Apple Health connection panel is under Activity; direct step sync requires the native iPhone wrapper and your permission. Android Health Connect needs its own native integration.</p></div></div><ActionButton variant="danger" onClick={clearData}><Trash2 size={16}/> Delete all local data</ActionButton></section>
            <section className="panel settings-activity-panel"><SectionHeader title="Water, steps & calorie credits" description="Choose daily goals and the weight used for walking estimates."/><form onSubmit={saveActivityPrefs}><div className="settings-fields"><label className="field"><span>Water goal (fl oz per day)</span><input required type="number" min="1" max="300" step="0.1" value={activityInput.waterOz} onChange={e => setActivityInput(v => ({...v, waterOz: Number(e.target.value)}))}/></label><label className="field"><span>Step goal (steps per day)</span><input required type="number" min="1" max="100000" step="1" value={activityInput.stepGoal} onChange={e => setActivityInput(v => ({...v, stepGoal: Number(e.target.value)}))}/></label><label className="field"><span>Walking estimate weight (lb, optional)</span><input type="number" min="0" max="1500" step="0.1" value={activityInput.bodyWeightLb || ""} placeholder="Enter your body weight" onChange={e => setActivityInput(v => ({...v, bodyWeightLb: Number(e.target.value)}))}/><small className="tiny-muted">This weight takes priority over weigh-ins from Progress. Clear it to use the latest Progress weigh-in.</small></label></div><label className="activity-checkbox"><input type="checkbox" checked={activityInput.creditStepCalories} onChange={e => setActivityInput(v => ({...v, creditStepCalories: e.target.checked}))}/><span><strong>Apply walking calories to net daily calories</strong><small>Turn off if your daily calorie target already includes your usual activity, or if you prefer not to earn calories back.</small></span></label><label className="activity-checkbox"><input type="checkbox" checked={activityInput.creditWorkoutCalories} onChange={e=>setActivityInput(v=>({...v,creditWorkoutCalories:e.target.checked}))}/><span><strong>Apply manually logged cardio calories</strong><small>Leave off if the same activity already counts toward walking credit.</small></span></label><button type="submit" className="button button-primary"><Check size={17}/> Save activity settings</button></form></section>
          </>}
        </div>
      </main>
      <footer className="footer">© ForgeFit · Built to move with you <span>v0.4 local preview</span></footer>
    </div>
    <nav className="bottom-nav" aria-label="Mobile navigation">
      {MOBILE_TABS.map(({ id, icon: Icon, label }, index) => (
        <div className="ff-tab-slot" key={id}>
          {index === 2 && <button type="button" className="ff-quick-trigger" aria-label="Quick actions" aria-haspopup="dialog" aria-expanded={quickActionsOpen} onClick={() => setQuickActionsOpen(true)}>
            <Plus size={26} strokeWidth={2.4} aria-hidden="true"/>
          </button>}
          <button type="button" onClick={() => go(id)} className={screen === id ? "active" : ""} aria-current={screen === id ? "page" : undefined}>
            <span className="ff-tab-icon"><Icon size={21} strokeWidth={screen === id ? 2.4 : 1.8} aria-hidden="true"/></span><span>{label}</span>
          </button>
        </div>
      ))}
    </nav>
    <BottomSheet open={quickActionsOpen} onClose={closeQuickActions} title="Quick actions">
      <div className="ff-mobile-actions">
        {QUICK_ACTIONS.map(({ id, icon: Icon, label }) => (
          <button className="ff-mobile-action" key={id} type="button" onClick={() => go(id)} aria-current={screen === id ? "page" : undefined}>
            <Icon size={22} aria-hidden="true"/><span>{label}</span><ChevronRight size={17} aria-hidden="true"/>
          </button>
        ))}
      </div>
    </BottomSheet>

    {fastMacroOpen&&<FastMacroLog open={fastMacroOpen} onClose={closeFastMacro} date={diaryDate} meal={meal} onAdd={quickAddMacros}/>}
    {scannerOpen && <BarcodeScanner onFound={findBarcode} onClose={()=>setScannerOpen(false)}/>}
    <BottomSheet open={selectedFood !== null} onClose={closePortionPicker} title={selectedFood?.name ?? "Food portion"}>
      {selectedFood && <><p className="tiny-muted">{selectedFood.brand ? selectedFood.brand+' · ':''}{selectedFood.source} · values per 100 grams</p><form className="custom-form" onSubmit={logSelectedFood}><div className="portion-controls"><label className="field"><span>Amount</span><input required type="number" min="0.01" max="10000" step="any" value={foodQuantity} onChange={e=>setFoodQuantity(e.target.value)}/></label><label className="field"><span>Serving size</span><select value={foodUnit} onChange={e=>setFoodUnit(e.target.value)}>{selectedUnits.map(unit=><option key={unit.id} value={unit.id}>{unit.name}</option>)}</select></label></div><div className="portion-macros"><span>Total weight <b>{n(foodGrams,1)} g</b></span><span>Calories <b>{n(previewMacros?.calories||0,1)} kcal</b></span><span>Protein <b>{n(previewMacros?.protein||0,1)} g</b></span><span>Carbs <b>{n(previewMacros?.carbs||0,1)} g</b></span><span>Fat <b>{n(previewMacros?.fat||0,1)} g</b></span></div><p className="tiny-muted">Serving sizes are based on the product label when available. The app won't guess the weight of a cup or piece for unknown foods.</p>{portionDestination==='diary'&&<>
        {portionExtraDates.map((date,i)=><div className="field-row" key={i}><label className="field"><span>Additional diary date {i+1}</span><input type="date" required value={date} onChange={e=>{const next=e.target.value;setPortionExtraDates(d=>d.map((old,j)=>i===j?next:old));}}/></label><button className="button button-outline" type="button" aria-label={`Remove additional date ${i+1}`} onClick={()=>setPortionExtraDates(d=>d.filter((_,j)=>i!==j))}>Remove</button></div>)}
        {portionExtraDates.length < MAX_FOOD_LOG_DATES - 1 && <button type="button" className="button button-outline" onClick={()=>setPortionExtraDates(d=>d.length < MAX_FOOD_LOG_DATES - 1 ? [...d,''] : d)}>Add another date</button>}
        {portionExtraDates.length > 0 && <div className="notice" aria-live="polite">
          {selectedDiaryDates ? <div><strong>Review {selectedDiaryDates.length} diary dates</strong><p>Each date gets the same portion in {meal}. Existing entries stay unchanged.</p><ul>{selectedDiaryDates.map(date => <li key={date}><time dateTime={date}>{date}</time></li>)}</ul></div> : <span>Choose a different valid date in each field. The current diary date ({diaryDate}) is already included.</span>}
        </div>}
      </>}<button type="submit" className="button button-primary full" disabled={portionDestination === "diary" && !selectedDiaryDates}><Plus size={18}/> {portionDestination==='recipe'?'Add measured ingredient to recipe':portionExtraDates.length?`Log to ${meal} on ${selectedDiaryDates?.length ?? portionExtraDates.length + 1} dates`:`Log to ${meal} · ${diaryDate}`}</button></form></>}
    </BottomSheet>
    {showCustom && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setShowCustom(false); }}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="custom-title"><div className="modal-head"><div><span className="panel-overline">PERSONALIZE YOUR DIARY</span><h2 id="custom-title">Create custom food</h2></div><button onClick={() => setShowCustom(false)} className="circle-button" aria-label="Close custom food"><X size={19}/></button></div><form onSubmit={addCustom} className="custom-form"><label className="field"><span>Food name</span><input autoFocus required maxLength={100} placeholder="e.g. Homemade protein smoothie" value={custom.name} onChange={e => setCustom(c => ({ ...c, name: e.target.value }))}/></label><div className="custom-grid">{(["calories", "protein", "carbs", "fat"] as const).map(key => <label className="field" key={key}><span>{key.charAt(0).toUpperCase() + key.slice(1)} ({key === "calories" ? "kcal" : "g"})</span><input required type="number" min="0" max="100000" step="0.1" value={custom[key]} placeholder="0" onChange={e => setCustom(c => ({ ...c, [key]: e.target.value }))}/></label>)}</div><div className="custom-grid">{(['fiber','sugar','sodium'] as const).map(key=><label className="field" key={key}><span>{key==='sodium'?'Sodium (mg)':`${key.charAt(0).toUpperCase()+key.slice(1)} (g)`} · optional</span><input type="number" min="0" max="100000" step="0.1" value={custom[key]} placeholder="Unknown" onChange={e=>setCustom(c=>({...c,[key]:e.target.value}))}/></label>)}</div><div className="notice modal-notice"><Info size={16}/> Values are for one serving. Unknown nutrients may be left blank. Added to {meal}.</div><button className="button button-primary full" type="submit"><Plus size={18}/> Add to diary</button></form></div></div>}
    {toast && <div className="toast" role="status"><Check size={17}/>{toast}</div>}
  </div>;
}
