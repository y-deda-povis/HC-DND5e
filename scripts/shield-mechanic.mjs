/**
 * Hardness & Cover: D&D 5e
 * Foundry VTT 14.371
 *
 * Надетый исправный щит позволяет блокировать урон без отдельного поднятия щита.
 */

const MODULE_ID = "hc-dnd5e";
const SYSTEM_ID = "dnd5e";
const FACE_AND_BACK_ID = "face-and-back";
const CONFIG_FLAG = "config";
const STATE_FLAG = "state";
const BLOCK_BANNED_FLAG = "blockBanned";
const BLOCK_EFFECT_FLAG = "blockDisabled";
const BLOCK_EFFECT_KEY = `flags.${MODULE_ID}.${BLOCK_EFFECT_FLAG}`;
const REACTION_FLAG = "reaction";
const BLOCK_RESOURCES = Object.freeze({
  reaction: { flag: "blockReaction", has: "hasUsedReaction", spend: "setReactionUsed", reset: "removeReactionUsed", counter: "reactionsUsed" },
  bonus: { flag: "blockBonusAction", has: "hasUsedBonusAction", spend: "setBonusActionUsed", reset: "removeBonusActionUsed", counter: "bonusActionsUsed" },
  action: { flag: "blockAction", has: "hasUsedAction", spend: "setActionUsed", reset: "removeActionUsed" }
});
const COVER_FLAG = "towerCover";
const COVER_PAYMENT_FLAG = "towerCoverPayment";
const TOWER_MOVEMENT_FLAG = "towerShieldMovement";
const BLOCK_RULES = Object.freeze({ blockRanged: true, blockSpellAttacks: true, meleeOnly: false });
const BASH_DEFAULTS = Object.freeze({ bashAttackBonus: 0, bashDamage: "1d4 + @abilities.str.mod", bashDamageType: "bludgeoning", bashProficient: true });

function bashValues(source = {}) {
  return { bashAttackBonus: number(source.bashAttackBonus, 0), bashDamage: String(source.bashDamage || BASH_DEFAULTS.bashDamage),
    bashDamageType: String(source.bashDamageType || BASH_DEFAULTS.bashDamageType), bashProficient: source.bashProficient !== false };
}

function damageTypeLabel(key) {
  return game.i18n.localize(CONFIG.DND5E?.damageTypes?.[key]?.label ?? key);
}

function damageTypeOptions(selected) {
  return Object.keys(CONFIG.DND5E?.damageTypes ?? {}).map(key =>
    `<option value="${esc(key)}" ${key === selected ? "selected" : ""}>${esc(damageTypeLabel(key))}</option>`).join("");
}

function bashFields(source) {
  const data = bashValues(source);
  return `<fieldset><legend>${t("Config.Bash")}</legend>
    <label>${t("Config.BashBonus")} <input name="bashAttackBonus" type="number" step="1" value="${data.bashAttackBonus}"></label>
    <label>${t("Config.BashDamage")} <input name="bashDamage" value="${esc(data.bashDamage)}"></label>
    <label>${t("Config.BashType")} <select name="bashDamageType">${damageTypeOptions(data.bashDamageType)}</select></label>
    <label class="checkbox"><input name="bashProficient" type="checkbox" ${data.bashProficient ? "checked" : ""}> ${t("Config.BashProficient")}</label></fieldset>`;
}

function readBashFields(form) {
  return bashValues(Object.fromEntries(Object.keys(BASH_DEFAULTS).map(key => [key,
    key === "bashProficient" ? (form.elements[key]?.checked ?? true) : form.elements[key]?.value])));
}

function midiOptionsKey(record) {
  // Midi 14.7 сохраняет в карточке options, а 14.6 — calcDamageOptions.
  return "calculatedDamages" in record || "options" in record ? "options" : "calcDamageOptions";
}

function midiRecordOptions(record) {
  return record?.[midiOptionsKey(record)];
}

function damageSource(context = {}) {
  const options = midiRecordOptions(context.damageItem ?? context.ditem);
  const cardUuid = context.midi?.itemCardUuid ?? options?.midi?.itemCardUuid;
  const message = context.originatingMessage ?? (cardUuid
    ? globalThis.fromUuidSync?.(cardUuid, { strict: false }) : null);
  const activity = context.activity ?? context.workflow?.activity ?? message?.getAssociatedActivity?.();
  const item = activity?.item ?? context.item ?? context.workflow?.item ?? message?.getAssociatedItem?.();
  const saved = midiMetadata(context)?.source ?? midiMetadata(options)?.source;
  if (!item && !activity && saved) return saved;
  const ids = [item?.id, item?.uuid, item?._stats?.compendiumSource, item?.flags?.core?.sourceId].filter(Boolean);
  return { name: item?.name || activity?.name || saved?.name || t("Block.UnknownAttack"),
    names: [item?.name, activity?.name, item?.flags?.babele?.originalName].filter(Boolean), ids };
}

function isRearAttack(actor, context = {}, target) {
  const module = FACE_AND_BACK_ID;
  if (!game.modules.get(module)?.active) return false;
  const record = context.damageItem ?? context.ditem;
  const cardUuid = context.midi?.itemCardUuid ?? midiRecordOptions(record)?.midi?.itemCardUuid;
  const card = context.originatingMessage ?? context.origin
    ?? (cardUuid ? globalThis.fromUuidSync?.(cardUuid, { strict: false }) : null);
  const origin = card?.getOriginatingMessage?.() ?? card;
  const state = context.workflow?.faceAndBackAttack ?? context.workflow?.attackRoll?.options?.[module]
    ?? card?.getFlag?.(module, "backAttack") ?? origin?.getFlag?.(module, "backAttack");
  if (!state || state.mode === "ignore") return false;
  if (state.mode === "apply") return true;
  const uuid = target?.uuid ?? target?.document?.uuid ?? record?.tokenUuid ?? context.midi?.tokenUuid ?? actor.token?.uuid;
  if (uuid) return state.rear?.[uuid] === true;
  // В штатной карточке dnd5e иногда передаётся только актёр, а не выбранный токен.
  const matching = Object.entries(state.rear ?? {}).filter(([tokenUuid]) =>
    globalThis.fromUuidSync?.(tokenUuid, { strict: false })?.actor?.uuid === actor.uuid);
  return matching.length > 0 && matching.every(([, rear]) => rear === true);
}

function normalizedName(value) {
  return String(value ?? "").normalize("NFKC").trim().replace(/^\[|\]$/g, "").replace(/\s+/g, " ").toLocaleLowerCase();
}

function isBlacklisted(context) {
  const source = damageSource(context);
  const names = (source.names ?? []).flatMap(name => [name, ...Array.from(name.matchAll(/\[([^\]]+)\]/g), match => match[1])]).map(normalizedName);
  const ids = (source.ids ?? []).flatMap(id => [id, id.split(".").at(-1)]);
  return (setting("blacklist") ?? []).some(entry => ids.includes(entry.trim()) || names.includes(normalizedName(entry)));
}

function blockRules(source = {}) {
  return Object.fromEntries(Object.entries(BLOCK_RULES).map(([key, fallback]) => [key,
    typeof source[key] === "boolean" ? source[key] : setting(`default${key[0].toUpperCase()}${key.slice(1)}`) ?? fallback]));
}

function isMagicalShield(shield) {
  const properties = shield?.system?.properties;
  if (shield?.system?.magicAvailable === false) return false;
  // Подготовленные свойства учитывают эффекты dnd5e/DAE; название и редкость не являются признаком магии.
  return Boolean(properties?.has?.("mgc") || (Array.isArray(properties) && properties.includes("mgc")));
}

function spellBlockLocked(shield) {
  return Boolean(setting("requireMagicalShield") && !isMagicalShield(shield));
}

function shieldBlockRules(shield, source = {}) {
  const rules = blockRules(source);
  if (setting("requireMagicalShield")) {
    if (!isMagicalShield(shield)) rules.blockSpellAttacks = false;
    else if (typeof source.blockSpellAttacks !== "boolean") rules.blockSpellAttacks = setting("defaultMagicalSpellBlock") ?? true;
  }
  return rules;
}

function blockRuleFields(source) {
  const rules = blockRules(source);
  return `<fieldset><legend>${t("Config.BlockRules")}</legend>${Object.keys(BLOCK_RULES).map(key => {
    const magic = key === "blockSpellAttacks" && setting("requireMagicalShield");
    return `<div class="block-rule-field">
      <label class="checkbox"><input type="checkbox" name="${key}" ${rules[key] ? "checked" : ""} ${magic && source.spellBlockLocked ? "disabled" : ""}> ${t(`Config.${key}`)}</label>
      <p class="hint">${t(`Config.BlockRuleHints.${key}`)}${magic ? ` ${t(source.spellBlockLocked ? "Config.MagicRequired" : "Config.MagicRuleHint")}` : ""}</p>
    </div>`;
  }).join("")}</fieldset>`;
}

function readBlockRules(form) {
  return Object.fromEntries(Object.keys(BLOCK_RULES).map(key => [key, Boolean(form.elements[key]?.checked)]));
}

function incomingAttackKind(context = {}) {
  const options = midiRecordOptions(context.damageItem ?? context.ditem);
  const saved = midiMetadata(context)?.attackKind ?? midiMetadata(options)?.attackKind;
  const workflow = context.workflow;
  const cardUuid = context.midi?.itemCardUuid ?? options?.midi?.itemCardUuid;
  const message = context.originatingMessage ?? (cardUuid
    ? globalThis.fromUuidSync?.(cardUuid, { strict: false }) : null);
  const activity = context.activity ?? workflow?.activity ?? message?.getAssociatedActivity?.();
  const item = activity?.item ?? context.item ?? workflow?.item ?? message?.getAssociatedItem?.();
  // Спасбросок и автоматический урон не имеют типа msak/rsak. Проверяем источник,
  // включая itemType из отложенной карточки Midi и старые метаданные «other».
  const isSpell = item?.type === "spell" || context.midi?.itemType === "spell"
    || options?.midi?.itemType === "spell";
  const mode = workflow?.attackMode ?? context.attackMode ?? message?.rolls?.find(roll => roll.options?.attackMode)?.options.attackMode;
  let type = ["mwak", "rwak", "msak", "rsak", "spell", "other"].includes(saved) ? saved
    : activity?.getActionType?.(mode) ?? activity?.actionType ?? context.actionType;
  if (!type && activity?.attack?.type?.value) {
    type = `${activity.attack.type.value === "ranged" ? "r" : "m"}${activity.attack.type.classification === "spell" ? "sak" : "wak"}`;
  }
  if (["mwak", "rwak", "msak", "rsak"].includes(type)) {
    if (["thrown", "thrown-offhand", "ranged"].includes(mode)) type = `r${type.slice(1)}`;
    if (isSpell) type = `${type[0]}sak`;
    return type;
  }
  if (isSpell || type === "spell") return "spell";
  if (activity || (type && type !== "unknown")) return "other";
  return "unknown";
}

function allowsAttack(data, kind) {
  if (!["mwak", "rwak", "msak", "rsak", "spell", "other"].includes(kind)) kind = "unknown";
  if (kind === "unknown") return !data.meleeOnly && data.blockRanged && data.blockSpellAttacks;
  if (data.meleeOnly && !["mwak", "msak"].includes(kind)) return false;
  if (!data.blockRanged && ["rwak", "rsak"].includes(kind)) return false;
  if (!data.blockSpellAttacks && ["msak", "rsak", "spell"].includes(kind)) return false;
  return true;
}

const PRESETS = Object.freeze({
  buckler: { hardness: 3, maxHP: 6, brokenThreshold: 3, acBonus: 1 },
  wood: { hardness: 3, maxHP: 12, brokenThreshold: 6, acBonus: 2 },
  steel: { hardness: 5, maxHP: 20, brokenThreshold: 10, acBonus: 2 },
  tower: { hardness: 5, maxHP: 20, brokenThreshold: 10, acBonus: 2, towerShield: true }
});

const COVER_TEMPLATE_DEFAULTS = Object.freeze({ towerShield: false, towerCoverMovementBonus: -5 });
const COVER_BONUS_SETTINGS = Object.freeze({
  towerCoverACBonus: "towerCoverBonus",
  towerCoverDexSaveBonus: "towerCoverDexSaveBonus"
});

function optionalCoverBonus(value) {
  return value == null || value === "" ? null : Math.trunc(number(value));
}

let originalApplyDamage;
const midiDamageDecisions = new WeakMap();
const pendingDamageUpdates = new WeakMap();
const actorDamageQueues = new Map();
const towerCoverCleanupQueues = new Map();
const committingBlocks = new Set();
let midiHookInstalled = false;
const midiDamageDisplays = new WeakMap();
const midiDisplayPrototypes = new WeakSet();

function midiMetadata(options) {
  return options?.midi?.[MODULE_ID];
}

function installMidiIntegration() {
  if (midiHookInstalled) Hooks.off("midi-qol.preTargetDamageApplication", onMidiPreTargetDamage);
  Hooks.on("midi-qol.preTargetDamageApplication", onMidiPreTargetDamage);
  midiHookInstalled = true;
  installMidiDamageDisplay();
}

function deferredMidiDisplay(workflow) {
  const existing = midiDamageDisplays.get(workflow);
  if (existing) return existing.phase === "pending" ? existing : null;
  if (workflow.readOnly || workflow.aborted || !isDnd5e() || !setting("enabled")
    || !setting("midiIntegration") || setting("promptMode") !== "ask") return null;
  // Midi 14.6.8 использует Set<Token>, новые сборки — TokenDocumentSet.
  const targets = workflow.targets?.documents ?? workflow.targets ?? [];
  for (const target of targets) {
    const actor = target?.actor ?? target?.document?.actor;
    const shield = getEquippedShield(actor);
    if (!shield || !canBlock(actor, shield) || isBlacklisted({ workflow }) || !allowsAttack(getShieldData(shield), incomingAttackKind({ workflow }))) continue;
    const state = { phase: "pending", requested: false, withheld: false };
    midiDamageDisplays.set(workflow, state);
    debug("Публикация урона Midi ожидает решений о блоке", { workflow: workflow.id });
    return state;
  }
  return null;
}

async function releaseMidiDamageDisplay(workflow) {
  const state = midiDamageDisplays.get(workflow);
  // Не начинаем новую задержку при чтении завершённой карточки.
  midiDamageDisplays.set(workflow, { phase: "released" });
  if (workflow.aborted || state?.phase !== "pending" || (!state.requested && !state.withheld)) return;
  // Повторно вызываем текущую цепочку обёрток, не сохраняем временный wrapped от libWrapper.
  await workflow.displayDamageRolls();
  debug("Решения о блоке завершены, урон Midi опубликован", { workflow: workflow.id });
}

function installMidiDamageDisplay() {
  const proto = midiAPI()?.Workflow?.prototype;
  if (!proto || midiDisplayPrototypes.has(proto) || typeof proto.displayDamageRolls !== "function") return;
  const display = function (wrapped, ...args) {
    const state = deferredMidiDisplay(this);
    if (state) { state.requested = true; return Promise.resolve(); }
    return wrapped(...args);
  };
  const rolls = function (wrapped) {
    const values = wrapped();
    const state = deferredMidiDisplay(this);
    if (!state) return values;
    // Одного пропуска displayDamageRolls недостаточно: атака/спасброски тоже сохраняют chatRolls.
    // Убираем урон только из набора для чата. Рабочие damageRolls Midi остаются нетронутыми.
    const damage = new Set([...(this.damageRolls ?? []), ...(this.otherDamageRolls ?? []), ...(this.bonusDamageRolls ?? [])]);
    const visible = values.filter(roll => !damage.has(roll));
    if (visible.length !== values.length) state.withheld = true;
    return visible;
  };
  const descriptor = Object.getOwnPropertyDescriptor(proto, "chatRolls");
  if (globalThis.libWrapper?.register) {
    libWrapper.register(MODULE_ID, "MidiQOL.Workflow.prototype.displayDamageRolls", display, "MIXED");
    if (descriptor?.get) libWrapper.register(MODULE_ID, "MidiQOL.Workflow.prototype.chatRolls", rolls, "WRAPPER");
  } else {
    const original = proto.displayDamageRolls;
    proto.displayDamageRolls = function (...args) { return display.call(this, original.bind(this), ...args); };
    if (descriptor?.get) Object.defineProperty(proto, "chatRolls", {
      ...descriptor, get() { return rolls.call(this, descriptor.get.bind(this)); }
    });
  }
  midiDisplayPrototypes.add(proto);
}

function debug(message, data) {
  if (setting("debugLogging")) console.debug(`${MODULE_ID} | ${message}`, data ?? "");
}

function midiAPI() {
  return game.modules?.get("midi-qol")?.active ? globalThis.MidiQOL : null;
}

function queueActorDamage(actor, task) {
  const previous = actorDamageQueues.get(actor.uuid) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  actorDamageQueues.set(actor.uuid, next);
  return next.finally(() => {
    if (actorDamageQueues.get(actor.uuid) === next) actorDamageQueues.delete(actor.uuid);
  });
}

function queueTowerCoverCleanup(actor, task) {
  const previous = towerCoverCleanupQueues.get(actor.uuid) ?? Promise.resolve();
  const next = previous.catch(() => {}).then(task);
  towerCoverCleanupQueues.set(actor.uuid, next);
  return next.finally(() => {
    if (towerCoverCleanupQueues.get(actor.uuid) === next) towerCoverCleanupQueues.delete(actor.uuid);
  });
}

function t(key, data = {}) {
  const fullKey = `${MODULE_ID}.${key}`;
  return Object.keys(data).length ? game.i18n.format(fullKey, data) : game.i18n.localize(fullKey);
}

function setting(key) {
  return game.settings.get(MODULE_ID, key);
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeHardness(value, fallback = 0) {
  const numeric = Number(value);
  if (value !== "" && value !== null && value !== undefined && Number.isFinite(numeric) && numeric >= 0) return Math.floor(numeric);
  const formula = String(value ?? "").trim();
  return formula && globalThis.Roll?.validate?.(formula) ? formula : fallback;
}

function parseHardness(value) {
  const formula = String(value ?? "").trim();
  if (/^\d+$/u.test(formula)) return Number(formula);
  if (formula && globalThis.Roll?.validate?.(formula)) return formula;
  throw new Error(t("Templates.Invalid"));
}

async function rollHardness(value, actor) {
  if (typeof value === "number") return { value: Math.floor(value), formula: null, roll: null };
  const formula = String(value);
  try {
    if (!globalThis.Roll?.validate?.(formula)) throw new Error("Invalid hardness formula");
    const roll = await new Roll(formula, actor?.getRollData?.() ?? {}).evaluate({ allowInteractive: false });
    const total = Number(roll.total);
    if (!Number.isFinite(total)) throw new Error("Hardness roll returned a non-finite result");
    return { value: Math.max(0, Math.floor(total)), formula, roll };
  } catch (error) {
    debug("Не удалось бросить формулу твёрдости", error);
    ui.notifications.warn(t("Notify.HardnessRollFailed"));
    return null;
  }
}

async function prepareHardness(value, actor) {
  if (typeof value === "number") return { value: Math.floor(value), formula: null, roll: null };
  const formula = String(value);
  if (setting("hardnessRollMode") === "chat") return { value: null, formula, roll: null };
  return rollHardness(formula, actor);
}

function hardnessDisplay(hardness) {
  if (hardness.roll) {
    const result = String(hardness.roll.result ?? hardness.value);
    return `${hardness.formula} (${result} = ${hardness.value})`;
  }
  return hardness.formula ?? String(hardness.value);
}

async function resolveHardness(hardness, actor) {
  return hardness.value === null ? rollHardness(hardness.formula, actor) : hardness;
}

async function publishHardnessRoll(actor, shield, hardness) {
  if (!hardness.roll) return;
  try {
    await hardness.roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor }),
      flavor: `<div class="${MODULE_ID}-hardness-roll"><img src="${esc(shield.img)}" alt=""><strong>${t("Block.HardnessRollTitle", { shield: esc(shield.name) })}</strong></div>`
    });
  } catch (error) {
    debug("Не удалось опубликовать бросок твёрдости", error);
    ui.notifications.warn(t("Notify.HardnessCardFailed"));
  }
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function esc(value) {
  return String(value ?? "").replace(/[&<>'\"]/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#039;", "\"": "&quot;"
  })[character]);
}

function isDnd5e() {
  return game.system?.id === SYSTEM_ID;
}

function isShield(item) {
  return item?.type === "equipment" && item.system?.type?.value === "shield";
}

function isEquippedShield(item) {
  return isShield(item) && Boolean(item.system?.equipped);
}

function inferPreset(shield) {
  const haystack = `${shield?.name ?? ""} ${shield?.system?.type?.baseItem ?? ""}`.toLocaleLowerCase();
  if (/(buckler|баклер)/u.test(haystack)) return "buckler";
  if (/(tower|башенн)/u.test(haystack)) return "tower";
  if (/(wood|wooden|деревян)/u.test(haystack)) return "wood";
  if (/(steel|стальн)/u.test(haystack)) return "steel";
  const configured = setting("defaultPreset");
  return configured === "auto" ? "steel" : configured;
}

function getShieldData(shield) {
  const storedConfig = shield?.getFlag(MODULE_ID, CONFIG_FLAG) ?? {};
  const preset = storedConfig.preset === "custom"
    ? "custom"
    : (storedConfig.preset && storedConfig.preset !== "auto" ? storedConfig.preset : inferPreset(shield));
  const fallback = preset === "custom"
    ? {
        hardness: setting("defaultHardness"),
        maxHP: setting("defaultHP"),
        brokenThreshold: Math.floor(setting("defaultHP") * setting("defaultBTPercent") / 100),
        acBonus: 2,
        ...COVER_TEMPLATE_DEFAULTS
      }
    : presetValues(preset) ?? presetValues("steel");
  const maxHP = Math.max(1, Math.floor(number(storedConfig.maxHP, fallback.maxHP)));
  const brokenThreshold = clamp(Math.floor(number(storedConfig.brokenThreshold, fallback.brokenThreshold)), 0, maxHP);
  const state = shield?.getFlag(MODULE_ID, STATE_FLAG) ?? {};
  const hp = clamp(number(state.hp, maxHP), 0, maxHP);
  const coverOverrides = Object.fromEntries(Object.keys(COVER_BONUS_SETTINGS).map(key =>
    [key, optionalCoverBonus(Object.hasOwn(storedConfig, key) ? storedConfig[key] : fallback[key])]));
  const enabledByDefault = !setting("defaultShieldBlockPlayersOnly") || !shield?.actor || shield.actor.hasPlayerOwner;
  return {
    preset,
    ...shieldBlockRules(shield, { ...fallback, ...storedConfig }),
    spellBlockLocked: spellBlockLocked(shield),
    enabled: storedConfig.enabled ?? enabledByDefault,
    hardness: normalizeHardness(storedConfig.hardness, fallback.hardness),
    maxHP,
    brokenThreshold,
    acBonus: Math.max(0, number(storedConfig.acBonus, fallback.acBonus)),
    towerShield: storedConfig.towerShield ?? fallback.towerShield ?? false,
    coverOverrides,
    ...Object.fromEntries(Object.entries(COVER_BONUS_SETTINGS).map(([key, world]) =>
      [key, coverOverrides[key] ?? number(setting(world), 2)])),
    towerCoverMovementBonus: number(storedConfig.towerCoverMovementBonus, fallback.towerCoverMovementBonus ?? -5),
    ...bashValues({ ...bashValues(fallback), ...storedConfig }),
    hp,
    broken: hp > 0 && hp <= brokenThreshold,
    destroyed: hp <= 0
  };
}

function getEquippedShield(actor) {
  if (!actor) return null;
  const dndShield = actor.shield;
  if (isEquippedShield(dndShield)) return dndShield;
  return actor.items?.find(isEquippedShield) ?? null;
}

function getActorShield(actor, { equippedOnly = false } = {}) {
  return equippedOnly ? getEquippedShield(actor) : (getEquippedShield(actor) ?? actor?.items?.find(isShield) ?? null);
}

function canBlock(actor, shield, data = getShieldData(shield), cost = blockResource()) {
  if (!actor || !isEquippedShield(shield) || !data.enabled || data.destroyed) return false;
  if (shieldBlockBanned(actor)) return false;
  if (data.broken && !setting("allowBrokenBlock")) return false;
  return canSpendBlockResource(actor, cost);
}

function shieldBlockBanned(actor) {
  return setting("globalBlockBan") || actor?.getFlag(MODULE_ID, BLOCK_BANNED_FLAG) === true
    || [true, 1, "true", "1"].includes(actor?.getFlag(MODULE_ID, BLOCK_EFFECT_FLAG));
}

async function toggleSelectedShieldBlockBan() {
  if (!game.user.isGM) return ui.notifications.warn(t("Macros.GMOnly"));
  const actors = new Map();
  for (const token of globalThis.canvas?.tokens?.controlled ?? []) {
    if (token.actor) actors.set(token.actor.uuid, token.actor);
  }
  if (!actors.size) return ui.notifications.warn(t("Macros.SelectTokens"));
  // Если часть выбранных актёров ещё не запрещена, первым запуском запрещаем всем выбранным.
  const blocked = [...actors.values()].some(actor => !actor.getFlag(MODULE_ID, BLOCK_BANNED_FLAG));
  await Promise.all([...actors.values()].map(actor => actor.setFlag(MODULE_ID, BLOCK_BANNED_FLAG, blocked)));
  ui.notifications.info(t(blocked ? "Macros.SelectedBlocked" : "Macros.SelectedRestored", { count: actors.size }));
}

async function toggleGlobalShieldBlockBan() {
  if (!game.user.isGM) return ui.notifications.warn(t("Macros.GMOnly"));
  const blocked = await game.settings.set(MODULE_ID, "globalBlockBan", !setting("globalBlockBan"));
  ui.notifications.info(t(blocked ? "Macros.AllBlocked" : "Macros.AllRestored"));
}

function blockResource() {
  const cost = setting("blockResource");
  return Object.hasOwn(BLOCK_RESOURCES, cost) ? cost : "reaction";
}

function blockResourceAPI(cost) {
  return cost !== "reaction" || setting("syncMidiReaction") ? midiAPI() : null;
}

function midiActionFlags(actor) {
  return game.modules.get("midi-qol")?.active ? actor.getFlag("midi-qol", "actions") : undefined;
}

function isNoReactionsEffect(effect) {
  return effect._stats?.compendiumSource === "Compendium.dnd5e.effects.ActiveEffect.tZuPpkTWg8lVjxhL"
    || effect.img === "systems/dnd5e/icons/svg/statuses/no-reactions.svg";
}

function canSpendBlockResource(actor, cost = blockResource()) {
  if (cost === "reaction" && actor.appliedEffects?.some(isNoReactionsEffect)) return false;
  if (!game.combat?.started) return true;
  const api = blockResourceAPI(cost);
  if (api?.[BLOCK_RESOURCES[cost].has]?.(actor)) return false;
  if (game.modules.get(FACE_AND_BACK_ID)?.active && actor.appliedEffects?.some(effect => {
    const turn = effect.getFlag?.(FACE_AND_BACK_ID, "defensiveTurn");
    return turn?.combatId === game.combat.id && turn.cost === cost;
  })) return false;
  const last = actor.getFlag(MODULE_ID, BLOCK_RESOURCES[cost].flag)
    ?? (cost === "reaction" ? actor.getFlag(MODULE_ID, REACTION_FLAG) : null);
  // После восстановления Midi снова разрешает расход, даже в пределах того же хода.
  return !last || last.combatId !== game.combat.id || (last.midiTracked && typeof api?.[BLOCK_RESOURCES[cost].has] === "function");
}

async function spendBlockResource(actor, cost) {
  if (!game.combat?.started) return;
  const api = blockResourceAPI(cost);
  const resource = BLOCK_RESOURCES[cost];
  const used = () => resource.counter ? number(midiActionFlags(actor)?.[resource.counter]) : 0;
  const before = used();
  const spent = {
    combatId: game.combat.id,
    round: game.combat.round,
    spentCombatantId: game.combat.combatant?.id ?? null,
    midiTracked: false
  };
  if (typeof api?.[resource.spend] === "function") {
    await api[resource.spend](actor);
    spent.midiTracked = Boolean(api[resource.has]?.(actor) || used() > before);
  }
  const flag = cost === "reaction" && !spent.midiTracked ? REACTION_FLAG : resource.flag;
  await actor.setFlag(MODULE_ID, flag, spent);
  if (cost === "reaction" && spent.midiTracked && actor.getFlag(MODULE_ID, REACTION_FLAG)) {
    await actor.unsetFlag(MODULE_ID, REACTION_FLAG);
  }
}

async function resetShieldResourcesOnTurn(combat, previous, current) {
  if (!combat.started || !current?.combatantId || !previous) return;
  if (current.round < previous.round || (current.round === previous.round && current.turn < previous.turn)) return;
  if (current.round === previous.round && current.combatantId === previous.combatantId) return;
  const actor = combat.combatant?.actor;
  if (!actor || combat.combatant.id !== current.combatantId || effectController(actor)?.id !== game.user.id) return;
  return queueActorDamage(actor, async () => {
    if (combat.round !== current.round || combat.combatant?.id !== current.combatantId) return;
    for (const [cost, resource] of Object.entries(BLOCK_RESOURCES)) {
      const stored = actor.getFlag(MODULE_ID, resource.flag);
      const flag = cost === "reaction" && !stored ? REACTION_FLAG : resource.flag;
      const last = stored ?? actor.getFlag(MODULE_ID, flag);
      if (!last || last.combatId !== combat.id) continue;
      if (last.round === current.round && last.spentCombatantId === current.combatantId) continue;
      const api = blockResourceAPI(cost);
      const actions = midiActionFlags(actor);
      const resetMode = cost === "reaction" ? actions?.reactionsReset : cost === "bonus" ? actions?.bonusActionsReset : undefined;
      const shared = last.midiTracked ?? (cost === "reaction" && (actions?.reactionsUsed > 0 || api?.hasUsedReaction?.(actor)));
      if (shared && (!resetMode || ["onTurnStart", "eachTurn"].includes(resetMode))) {
        await api?.[resource.reset]?.(actor, true);
        const stored = actor._source?.flags?.["midi-qol"]?.actions;
        if (cost === "reaction" && api?.removeReactionUsed && (stored?.reaction || stored?.reactionsUsed > 0 || stored?.reactionCombatRound)) {
          await actor.update({
            "flags.midi-qol.actions.reaction": false,
            "flags.midi-qol.actions.reactionsUsed": 0,
            "flags.midi-qol.actions.-=reactionCombatRound": null
          });
        }
      }
      await actor.unsetFlag(MODULE_ID, flag);
    }
  });
}

function refreshReactionDisplay(actor) {
  for (const token of actor?.getActiveTokens?.() ?? []) token.renderFlags?.set({ redrawEffects: true });
  refreshShieldSheets(actor);
}

function getPromptRecipients(actor) {
  const mode = setting("promptRecipient");
  if (mode === "applying") return [game.user];
  if (mode === "gm") return [game.users.activeGM ?? game.user];
  const ownerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const owners = game.users.filter(user => user.active && actor.testUserPermission(user, ownerLevel)
    && (!user.isGM || actor.ownership?.[user.id] >= ownerLevel));
  return owners.length ? owners : [game.user.isGM ? game.user : game.users.activeGM ?? game.user];
}

function dialogV2() {
  return foundry.applications.api.DialogV2;
}

const BLOCK_QUERY = `${MODULE_ID}.block`;
const BLOCK_CLOSE_QUERY = `${MODULE_ID}.closeBlock`;
const openBlockRequests = new Map();

async function showBlockRequest({ id, config }, { user }) {
  const key = `${user.id}:${id}`;
  if (openBlockRequests.has(key)) return null;
  const request = { app: null, closed: false };
  openBlockRequests.set(key, request);
  try {
    return await dialogV2().wait({
      ...config,
      render: (_event, app) => {
        request.app = app;
        if (request.closed) void app.close();
      }
    });
  } finally {
    openBlockRequests.delete(key);
  }
}

function closeBlockRequest({ id }, { user }) {
  const request = openBlockRequests.get(`${user.id}:${id}`);
  if (!request) return;
  request.closed = true;
  return request.app?.close();
}

function queryBlockRecipient(target, name, payload, timeout) {
  const context = { user: game.user };
  if (target.id === game.user.id) {
    return name === BLOCK_QUERY ? showBlockRequest(payload, context) : closeBlockRequest(payload, context);
  }
  return target.query(name, payload, { timeout });
}

async function askForBlock(actor, shield, damage, data, source = {}) {
  const targets = getPromptRecipients(actor);
  const seconds = clamp(number(setting("blockTimeout"), 15), 1, 300);
  const duration = seconds * 1000;
  const deadline = performance.now() + duration;
  const serverNow = game.time?.serverTime;
  const serverDeadline = Number.isFinite(serverNow) ? `data-shield-server-end="${serverNow + duration}"` : "";
  const configFor = target => {
    const revealDamage = target.isGM || setting("showIncomingDamage");
    return {
      window: { title: t("Block.Title") },
      position: { width: 420 },
      classes: ["dialog", `${MODULE_ID}-block-dialog`],
      content: `<section class="${MODULE_ID}-prompt" data-shield-duration="${duration}" ${serverDeadline}>
        <p class="block-bearer">${esc(actor.name)}</p>
        <p class="block-incoming">${revealDamage ? t("Block.IncomingDamage", { damage }) : t("Block.HiddenDamage")}</p>
        <div class="block-shield">
          <p class="block-question">${t("Block.Prompt", { shield: esc(shield.name), attack: esc(source.name || t("Block.UnknownAttack")) })}</p>
          <div class="block-stats">
            <div><span>${t("Sheet.Hardness")}</span><strong>${esc(hardnessDisplay(data.hardness))}</strong></div>
            <div><span>${t("Block.ShieldHP")}</span><strong>${data.hp} / ${data.maxHP}</strong></div>
          </div>
        </div>
        ${revealDamage && data.hardness.value !== null ? `<p class="hint">${t("Block.Remaining", { remaining: Math.max(0, damage - data.hardness.value) })}</p>` : ""}
        <p class="block-timer" role="timer">${t("Block.Timer")} <strong data-shield-seconds>${seconds}</strong> ${t("Block.Seconds")}</p>
      </section>`,
      buttons: [
        { action: "block", label: t("Block.Use"), icon: "fa-solid fa-shield-halved", default: true },
        { action: "pass", label: t("Block.Pass"), icon: "fa-solid fa-arrow-right" }
      ],
      rejectClose: false
    };
  };
  const DialogV2 = dialogV2();
  const id = targets.length > 1 ? foundry.utils.randomID() : null;
  let timeout;
  try {
    const requests = targets.map(async target => {
      const config = configFor(target);
      if (!id) return target.id === game.user.id ? DialogV2.wait(config) : DialogV2.query(target, "wait", config);
      const answer = await queryBlockRecipient(target, BLOCK_QUERY, { id, config }, duration + 1000);
      if (answer !== "block" && answer !== "pass") throw new Error("Block dialog closed");
      return answer;
    });
    const request = id ? Promise.any(requests).catch(() => "pass") : requests[0];
    const response = await Promise.race([request, new Promise(resolve => { timeout = setTimeout(() => resolve("pass"), duration); })]);
    return response === "block" && performance.now() < deadline;
  } catch (error) {
    debug("Не удалось запросить блок; урон применяется без блока", error);
    ui.notifications.warn(t("Notify.PromptFailed"));
    return false;
  } finally {
    clearTimeout(timeout);
    if (id) for (const target of targets) {
      void Promise.resolve().then(() => queryBlockRecipient(target, BLOCK_CLOSE_QUERY, { id }, 2000)).catch(() => {});
    }
  }
}

const promptTimers = new WeakMap();
function startBlockTimer(app) {
  const root = app.element?.querySelector?.(`.${MODULE_ID}-prompt[data-shield-duration]`);
  if (!root || promptTimers.has(app)) return;
  const duration = Number(root.dataset.shieldDuration);
  if (!Number.isFinite(duration) || duration <= 0) return;
  const serverEnd = Number(root.dataset.shieldServerEnd);
  const serverNow = game.time?.serverTime;
  // Время сервера Foundry общее для клиентов. После открытия отсчитываем время монотонно.
  const remainingMs = Number.isFinite(serverEnd) && Number.isFinite(serverNow)
    ? clamp(serverEnd - serverNow, 0, duration) : duration;
  const deadline = performance.now() + remainingMs;
  const tick = () => {
    const remaining = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    const counter = app.element.querySelector("[data-shield-seconds]");
    if (counter) counter.textContent = String(remaining);
    if (!remaining) {
      clearInterval(promptTimers.get(app)); promptTimers.delete(app);
      for (const button of app.element.querySelectorAll("button")) button.disabled = true;
      void app.close();
    }
  };
  promptTimers.set(app, setInterval(tick, 250));
  app.addEventListener?.("close", () => { clearInterval(promptTimers.get(app)); promptTimers.delete(app); }, { once: true });
  tick();
}

function previewDamage(actor, damages, options) {
  if (Number.isNumeric(damages)) return Math.max(0, Number(damages));
  try {
    const previewOptions = { ...options, [MODULE_ID]: { preview: true } };
    const summary = actor.calculateDamage(damages, previewOptions);
    return Math.max(0, number(summary?.amount));
  } catch (error) {
    debug("Не удалось предварительно рассчитать урон", error);
    return 0;
  }
}

function rewriteHitPointUpdates(actor, amount, updates, reduction) {
  const hp = actor.system.attributes.hp;
  const hpSource = actor.system._source.attributes.hp;
  const remaining = Math.max(0, amount - reduction);
  const tempLoss = Math.min(number(hp.temp), remaining);
  const tempMax = Math.max(0, number(hpSource.tempmax) - number(updates["system.attributes.hp.tempmax"], hpSource.tempmax));
  const hpLoss = clamp(remaining - tempLoss, -number(hp.damage) + tempMax, number(hp.value) - tempMax);
  // Сохраняем новые временные ОЗ и сторонние изменения того же пакета обновления.
  const originalTemp = Math.max(0, number(hp.temp) - amount);
  const originalHpLoss = clamp(amount - Math.min(number(hp.temp), amount), -number(hp.damage) + tempMax, number(hp.value) - tempMax);
  updates["system.attributes.hp.temp"] = Math.max(number(updates["system.attributes.hp.temp"], originalTemp), number(hp.temp) - tempLoss);
  updates["system.attributes.hp.value"] = number(updates["system.attributes.hp.value"], number(hp.value) - originalHpLoss) + originalHpLoss - hpLoss;
}

function onPreApplyDamage(actor, amount, updates, options) {
  if (options?.midiUndo) return;
  const planned = midiMetadata(options)?.midiBlock;
  // В Midi 14.7 обычное применение помечено явно, даже если лечение превысило остаток урона.
  if (planned && (amount >= 0 || options.midiUndo === false)) pendingDamageUpdates.set(updates, {
    actorUuid: actor.uuid, midiBlock: planned, amount, nativeHandled: options[MODULE_ID]?.nativeHandled
  });
  // Ручные карточки Midi могут обходить и applyDamage, и workflow-хук.
  // Асинхронный диалог запускается в update-обёртке, а не в синхронном хуке.
  if (options?.midi && !options?.[MODULE_ID] && !midiMetadata(options)?.midiHandled && amount >= 0) {
    const hp = actor.system.attributes.hp;
    const loss = number(hp.value) - number(updates["system.attributes.hp.value"], hp.value)
      + number(hp.temp) - number(updates["system.attributes.hp.temp"], hp.temp);
    if (Math.max(amount, loss) > 0) pendingDamageUpdates.set(updates, { actorUuid: actor.uuid, amount: Math.max(amount, loss) });
  }
  const block = options?.[MODULE_ID]?.block;
  if (!block || block.actorUuid !== actor.uuid || amount <= 0) return;
  block.resolved = true;
  block.amount = amount;
  const reduction = Math.min(Math.max(0, number(block.hardness)), amount);
  block.applied = reduction;
  block.remaining = Math.max(0, amount - reduction);
  rewriteHitPointUpdates(actor, amount, updates, reduction);
  pendingDamageUpdates.set(updates, { actorUuid: actor.uuid, nativeBlock: block });
}

async function updateShieldState(shield, state, { equip = false } = {}) {
  if (equip && !shield.system.equipped) {
    await shield.update({ [`flags.${MODULE_ID}.${STATE_FLAG}`]: state, "system.equipped": true });
  } else {
    await shield.setFlag(MODULE_ID, STATE_FLAG, state);
  }
  if (!state.destroyed) return;
  const weapon = shield.actor?.items?.find(item => item.getFlag(MODULE_ID, "bashShieldUuid") === shield.uuid);
  if (weapon?.system?.equipped) await weapon.update({ "system.equipped": false });
}

function shouldUnequipShield({ broken, destroyed }) {
  return destroyed ? setting("autoUnequipDestroyed") : broken && setting("autoUnequipBroken");
}

function degradedShieldAC(bonus, data, mode) {
  if (mode === "off" || bonus <= 0) return bonus;
  if (data.destroyed) return 0;
  if (mode === "proportional") return Math.floor(bonus * data.hp / data.maxHP);
  if (!data.broken) return bonus;
  if (mode === "minusOne") return Math.max(0, bonus - 1);
  return mode === "half" ? Math.floor(bonus / 2) : bonus;
}

const degradedArmor = new WeakMap();

function restoreShieldDegradation(ac) {
  const previous = ac && degradedArmor.get(ac);
  if (!previous) return;
  degradedArmor.delete(ac);
  if (ac.shield !== previous.applied) return;
  ac.shield = previous.original;
  if (Number.isFinite(ac.value)) ac.value -= previous.delta;
}

function applyShieldDegradation(actor) {
  const ac = actor.system?.attributes?.ac;
  restoreShieldDegradation(ac);
  const mode = setting("shieldACDegradation");
  if (!mode || mode === "off" || !setting("enabled")) return;
  if (!isEquippedShield(ac?.equippedShield) || !Number.isFinite(ac.shield)) return;
  const data = getShieldData(ac.equippedShield);
  if (!data.enabled) return;
  const originalShield = ac.shield;
  ac.shield = degradedShieldAC(originalShield, data, mode);
  if (ac.shield === originalShield) return;
  let delta = 0;
  if (!Number.isFinite(ac.override) && ac.calc !== "flat" && Number.isFinite(ac.value)) {
    const original = ac.base + ac.bonus + ac.cover + originalShield;
    const floor = number(ac.min);
    if (Number.isFinite(original)) delta = Math.max(floor, original - originalShield + ac.shield) - Math.max(floor, original);
    ac.value += delta;
  }
  degradedArmor.set(ac, { original: originalShield, applied: ac.shield, delta });
}

function refreshShieldArmorClass() {
  const actors = new Set(game.actors?.contents ?? []);
  for (const token of globalThis.canvas?.scene?.tokens ?? []) if (token.actor) actors.add(token.actor);
  for (const actor of actors) {
    const ac = actor.system?.attributes?.ac;
    if (!ac || (!ac.equippedShield && !degradedArmor.has(ac))) continue;
    const { shield, value } = ac;
    applyShieldDegradation(actor);
    if (ac.shield !== shield || ac.value !== value) actor.render?.(false);
  }
  refreshShieldSheets();
}

function shieldArmorBonus(shield, data) {
  const ac = shield.actor?.system?.attributes?.ac;
  if (ac?.equippedShield?.uuid === shield.uuid && Number.isFinite(ac.shield)) {
    return degradedArmor.get(ac)?.original ?? ac.shield;
  }
  const armor = shield.system.armor;
  const base = number(armor?.value, data.acBonus);
  const magic = shield.system.magicAvailable && armor?.magicalBonus
    ? globalThis.dnd5e?.utils?.simplifyBonus?.(armor.magicalBonus, shield.actor?.getRollData?.({ deterministic: true }) ?? {})
    : 0;
  return base + number(magic);
}

function installShieldArmorClass() {
  const cls = CONFIG.Actor.documentClass;
  if (typeof cls?.prototype?.prepareData !== "function") return;
  const wrapper = function (wrapped, ...args) {
    restoreShieldDegradation(this.system?.attributes?.ac);
    const result = wrapped(...args);
    applyShieldDegradation(this);
    return result;
  };
  if (globalThis.libWrapper?.register) libWrapper.register(MODULE_ID, "CONFIG.Actor.documentClass.prototype.prepareData", wrapper, "WRAPPER");
  else {
    const original = cls.prototype.prepareData;
    cls.prototype.prepareData = function (...args) { return wrapper.call(this, original.bind(this), ...args); };
  }
  if (setting("shieldACDegradation") !== "off") refreshShieldArmorClass();
}

async function postBlock(actor, shield, block) {
  const data = getShieldData(shield);
  const baseAC = shieldArmorBonus(shield, data);
  const remaining = Math.max(0, number(block.remaining));
  const hp = clamp(data.hp - remaining, 0, data.maxHP);
  const state = {
    ...shield.getFlag(MODULE_ID, STATE_FLAG),
    hp,
    broken: hp > 0 && hp <= data.brokenThreshold,
    destroyed: hp <= 0,
    lastDamage: remaining,
    updatedAt: Date.now()
  };
  await updateShieldState(shield, state);
  await playShieldSound(data, state);
  await spendBlockResource(actor, block.cost ?? blockResource());

  if (shouldUnequipShield(state) && shield.system.equipped) {
    await shield.update({ "system.equipped": false });
  }
  if ((state.broken || state.destroyed) && getTowerCoverEffect(actor, shield)) {
    await getTowerCoverEffect(actor, shield).delete();
  }
  if (setting("createChatCards")) await createBlockCard(actor, shield, data, state, block);
  if (state.destroyed) ui.notifications.warn(t("Notify.Destroyed", { shield: shield.name }));
  else if (state.broken && !data.broken) {
    let message = t(setting("allowBrokenBlock") ? "Notify.BrokenStillBlocks" : "Notify.Broken", { shield: shield.name });
    const penalty = data.enabled && setting("enabled")
      ? baseAC - degradedShieldAC(baseAC, { ...data, ...state }, setting("shieldACDegradation")) : 0;
    if (penalty > 0) message += ` ${t("Notify.BrokenACPenalty", { penalty })}`;
    ui.notifications.warn(message);
  }
}

async function createBlockCard(actor, shield, before, after, block) {
  const hpPercent = clamp(after.hp / before.maxHP * 100, 0, 100);
  const thresholdPercent = clamp(before.brokenThreshold / before.maxHP * 100, 0, 100);
  const condition = after.destroyed ? "destroyed" : after.broken ? "broken" : "ready";
  const conditionLabel = after.destroyed ? t("State.Destroyed") : after.broken ? t("State.Broken") : t("Sheet.Ready");
  const savedTheme = setting("chatCardTheme");
  const selectedTheme = savedTheme === "no" ? "classic" : savedTheme;
  const theme = ["light", "dark", "classic", "parchment"].includes(selectedTheme) ? `${selectedTheme}-theme` : "light-theme";
  const hardness = number(block.hardness, block.applied);
  const layout = setting("chatCardLayout") === "l" ? "flow" : "ledger";
  const damageBreakdown = layout === "flow"
    ? `<p class="damage-section-title centered">${t("Block.FlowTitle")}</p>
      <div class="damage-flow flow-large" role="group" aria-label="${t("Block.FlowTitle")}">
        <div class="damage-step incoming"><span>${t("Block.Damage")}</span><strong>${number(block.amount)}</strong></div>
        <span class="damage-flow-arrow" aria-hidden="true">→</span>
        <div class="damage-step hardness"><span>${t("Block.Hardness")}</span><strong>${hardness}</strong></div>
        <span class="damage-flow-arrow" aria-hidden="true">→</span>
        <div class="damage-step remaining"><span>${t("Block.RemainingShort")}</span><strong>${number(block.remaining)}</strong></div>
      </div>`
    : `<p class="damage-section-title">${t("Block.LedgerTitle")}</p>
      <dl class="shield-ledger" aria-label="${t("Block.LedgerTitle")}">
        <div class="incoming"><dt>${t("Block.Damage")}</dt><dd>${number(block.amount)}</dd></div>
        <div class="hardness"><dt>${t("Block.Hardness")}</dt><dd>${hardness}</dd></div>
        <div class="remaining"><dt>${t("Block.RemainingShort")}</dt><dd>${number(block.remaining)}</dd></div>
      </dl>`;
  const thresholdMarker = before.brokenThreshold > 0
    ? `<span class="durability-threshold" style="left: ${thresholdPercent}%" title="${t("Sheet.BrokenThreshold")}: ${before.brokenThreshold}"></span>`
    : "";
  const content = `<section class="${MODULE_ID}-card shield-block-card ${theme}">
    <header><img src="${esc(shield.img)}" alt=""><strong>${t("Block.CardTitle")}</strong></header>
    ${damageBreakdown}
    <p class="damage-section-title${layout === "flow" ? " centered" : ""}">${t("Block.OutcomeTitle")}</p>
    <div class="damage-outcomes" role="group" aria-label="${t("Block.OutcomeTitle")}">
      <div class="damage-outcome actor"><span>${t("Block.ToActor")}</span><strong>${number(block.remaining)}</strong></div>
      <div class="damage-outcome shield"><span>${t("Block.ToShieldShort")}</span><strong>${number(block.remaining)}</strong></div>
    </div>
    <div class="shield-durability ${condition}">
      <div class="durability-label"><strong>${t("Block.ShieldHP")}: ${after.hp} / ${before.maxHP}</strong><span>${conditionLabel}</span></div>
      <div class="durability-track" role="meter" aria-label="${t("Block.ShieldHP")}" aria-valuemin="0" aria-valuemax="${before.maxHP}" aria-valuenow="${after.hp}">
        <span class="durability-fill" style="width: ${hpPercent}%"></span>
        ${thresholdMarker}
      </div>
      <div class="durability-legend">${t("Sheet.BrokenThreshold")}: ${before.brokenThreshold}</div>
    </div>
  </section>`;
  await ChatMessage.create({ content, speaker: ChatMessage.getSpeaker({ actor }) });
}

async function interceptedApplyDamage(actor, damages, options = {}, apply = originalApplyDamage.bind(actor)) {
  if (!setting("enabled") || !isDnd5e() || options?.[MODULE_ID]?.skipInterception || midiMetadata(options)?.midiHandled) {
    return apply(damages, options);
  }
  const shield = getEquippedShield(actor);
  if (!shield) return apply(damages, options);
  const data = getShieldData(shield);
  if (!canBlock(actor, shield, data) || isRearAttack(actor, options) || isBlacklisted(options) || !allowsAttack(data, incomingAttackKind(options))) return apply(damages, options);
  if (!shield.isOwner && !game.user.isGM) return apply(damages, options);

  const damage = previewDamage(actor, damages, options);
  if (damage <= 0) return apply(damages, options);

  const promptMode = setting("promptMode");
  if (promptMode === "manual") return apply(damages, options);
  const hardness = await prepareHardness(data.hardness, actor);
  if (hardness === null) return apply(damages, options);
  const blockData = { ...data, hardness };
  const cost = blockResource();
  const selected = promptMode === "automatic" || await askForBlock(actor, shield, damage, blockData, damageSource(options));
  if (!selected || cost !== blockResource() || !canBlock(actor, shield) || isBlacklisted(options) || !allowsAttack(getShieldData(shield), incomingAttackKind(options))) return apply(damages, options);
  const resolvedHardness = await resolveHardness(blockData.hardness, actor);
  if (resolvedHardness === null) return apply(damages, options);
  await publishHardnessRoll(actor, shield, resolvedHardness);

  const block = {
    actorUuid: actor.uuid,
    shieldUuid: shield.uuid,
    cost,
    amount: damage,
    hardness: resolvedHardness.value,
    applied: 0,
    remaining: damage
  };
  const result = await apply(damages, { ...options, [MODULE_ID]: { block } });
  return result;
}

function patchApplyDamage() {
  const cls = CONFIG.Actor.documentClass;
  if (!cls?.prototype?.applyDamage || originalApplyDamage) return;
  originalApplyDamage = cls.prototype.applyDamage;
  const wrapper = function (wrapped, damages, options = {}) {
    const tagged = { ...options, [MODULE_ID]: { ...options[MODULE_ID], nativeHandled: true } };
    return queueActorDamage(this, () => interceptedApplyDamage(this, damages, tagged, wrapped));
  };
  const updateWrapper = function (wrapped, updates, options = {}) {
    return interceptMidiUpdate(this, wrapped, updates, options);
  };
  if (globalThis.libWrapper?.register) {
    libWrapper.register(MODULE_ID, "CONFIG.Actor.documentClass.prototype.applyDamage", wrapper, "WRAPPER");
    libWrapper.register(MODULE_ID, "CONFIG.Actor.documentClass.prototype.update", updateWrapper, "WRAPPER");
  } else {
    cls.prototype.applyDamage = function (...args) { return wrapper.call(this, originalApplyDamage.bind(this), ...args); };
    const originalUpdate = cls.prototype.update;
    cls.prototype.update = function (...args) { return updateWrapper.call(this, originalUpdate.bind(this), ...args); };
  }
}

function midiIncomingDamage(damageItem) {
  // Урон уже включает спасброски, сопротивления и изменения CAT/DAE.
  const details = damageItem.calculatedDamages ?? damageItem.damageDetail;
  if (!Array.isArray(details)) return 0;
  // Midi 14.7 считает лечение и поглощение отдельно от урона даже в смешанной карточке.
  const total = details.reduce((sum, part) => {
    if (["temphp", "midi-none", "vitality", "maximum", "healing"].includes(part.type)
      || part.active?.absorption || part.active?.type?.absorption) return sum;
    return sum + number(part.value);
  }, 0);
  return Math.max(0, Math.floor(total));
}

async function onMidiPreTargetDamage(target, context) {
  const damageItem = context?.damageItem ?? context?.ditem;
  const actor = target?.actor ?? target?.document?.actor;
  if (!damageItem || !actor || !setting("enabled") || !setting("midiIntegration") || !isDnd5e()) return;
  if (midiDamageDecisions.has(damageItem)) return midiDamageDecisions.get(damageItem);
  const decision = (async () => {
    const options = damageItem[midiOptionsKey(damageItem)] ??= {};
    options.midi ??= {};
    const metadata = options.midi[MODULE_ID] ??= {};
    metadata.attackKind = incomingAttackKind(context);
    metadata.source = damageSource(context);
    if (isRearAttack(actor, context, target)) { metadata.midiHandled = true; return; }
    const shield = getEquippedShield(actor);
    const damage = midiIncomingDamage(damageItem);
    const mode = setting("promptMode");
    if (!shield || damage <= 0 || mode === "manual" || damageItem.wasHit === false || !canBlock(actor, shield)) return;
    const api = midiAPI();
    if (!api?.modifyDamageBy) { debug("Midi-QOL.modifyDamageBy недоступен"); return; }
    const data = getShieldData(shield);
    if (isBlacklisted(context) || !allowsAttack(data, metadata.attackKind)) { metadata.midiHandled = true; return; }
    const hardness = await prepareHardness(data.hardness, actor);
    if (hardness === null) { metadata.midiHandled = true; return; }
    const blockData = { ...data, hardness };
    const cost = blockResource();
    const selected = mode === "automatic" || await askForBlock(actor, shield, damage, blockData, metadata.source);
    // Midi сохраняет в карточке только разрешённые scopes options, включая midi.
    metadata.midiHandled = true;
    if (!selected || cost !== blockResource() || !canBlock(actor, shield) || isBlacklisted(context) || !allowsAttack(getShieldData(shield), metadata.attackKind)) return;
    const resolvedHardness = await resolveHardness(blockData.hardness, actor);
    if (resolvedHardness === null) return;
    await publishHardnessRoll(actor, shield, resolvedHardness);
    const applied = Math.min(damage, resolvedHardness.value);
    const block = {
      id: foundry.utils.randomID(), actorUuid: actor.uuid, shieldUuid: shield.uuid,
      amount: damage, hardness: resolvedHardness.value, applied, remaining: damage - applied, cost
    };
    damageItem.details ??= [];
    api.modifyDamageBy({ damageItem, value: -applied, reason: t("Block.CardTitle") });
    metadata.midiBlock = block;
    debug("Блок подготовлен в workflow Midi-QOL", block);
    // ОЗ щита и реакция расходуются только после реального actor.update на клиенте владельца/ГМ.
  })();
  midiDamageDecisions.set(damageItem, decision);
  return decision;
}

async function commitMidiBlock(actor, block) {
  if (!block || block.actorUuid !== actor.uuid || committingBlocks.has(block.id)) return;
  const shield = actor.items?.find(item => item.uuid === block.shieldUuid);
  if (!isShield(shield) || (!shield.isOwner && !game.user.isGM)) return;
  const ids = shield.getFlag(MODULE_ID, STATE_FLAG)?.blockIds ?? [];
  if (ids.includes(block.id)) return;
  committingBlocks.add(block.id);
  try {
    await postBlock(actor, shield, block);
    // Повторное применение одной карточки не списывает ресурс щита повторно.
    await shield.setFlag(MODULE_ID, `${STATE_FLAG}.blockIds`, [...ids, block.id].slice(-50));
    debug("Блок Midi-QOL применён", block);
  } finally { committingBlocks.delete(block.id); }
}

async function interceptMidiUpdate(actor, wrapped, updates, options) {
  const pending = pendingDamageUpdates.get(updates);
  pendingDamageUpdates.delete(updates);
  const planned = pending?.actorUuid === actor.uuid ? pending.midiBlock : null;
  if (pending?.nativeBlock && pending.actorUuid === actor.uuid) {
    ensureBlockUpdate(updates, pending.nativeBlock);
    const result = await wrapped(updates, options);
    const shield = actor.items?.find(item => item.uuid === pending.nativeBlock.shieldUuid);
    if (result && shield) await postBlock(actor, shield, pending.nativeBlock);
    return result;
  }
  if (planned) {
    const apply = async () => {
      const shield = actor.items?.find(item => item.uuid === planned.shieldUuid);
      const alreadyApplied = shield?.getFlag(MODULE_ID, STATE_FLAG)?.blockIds?.includes(planned.id);
      const cost = planned.cost ?? blockResource();
      if (!alreadyApplied && !canBlock(actor, shield, getShieldData(shield), cost)) {
        // Отложенная карточка может применяться уже после расхода нужного ресурса.
        restoreUnblockedDamage(actor, updates, pending.amount, planned.applied);
        return wrapped(updates, options);
      }
      ensureBlockUpdate(updates, planned);
      const result = await wrapped(updates, options);
      if (result) await commitMidiBlock(actor, planned);
      return result;
    };
    return pending.nativeHandled ? apply() : queueActorDamage(actor, apply);
  }
  if (!pending || pending.actorUuid !== actor.uuid || !setting("enabled") || !setting("midiIntegration")) return wrapped(updates, options);
  return queueActorDamage(actor, async () => {
    const shield = getEquippedShield(actor);
    if (!shield || !canBlock(actor, shield) || (!shield.isOwner && !game.user.isGM) || setting("promptMode") === "manual") return wrapped(updates, options);
    const data = getShieldData(shield);
    if (isRearAttack(actor, options) || isBlacklisted(options) || !allowsAttack(data, incomingAttackKind(options))) return wrapped(updates, options);
    const hardness = await prepareHardness(data.hardness, actor);
    if (hardness === null) return wrapped(updates, options);
    const blockData = { ...data, hardness };
    const cost = blockResource();
    const selected = setting("promptMode") === "automatic" || await askForBlock(actor, shield, pending.amount, blockData, damageSource(options));
    if (!selected || cost !== blockResource() || !canBlock(actor, shield) || isBlacklisted(options) || !allowsAttack(getShieldData(shield), incomingAttackKind(options))) return wrapped(updates, options);
    const resolvedHardness = await resolveHardness(blockData.hardness, actor);
    if (resolvedHardness === null) return wrapped(updates, options);
    await publishHardnessRoll(actor, shield, resolvedHardness);
    const block = { amount: pending.amount, hardness: resolvedHardness.value, applied: Math.min(resolvedHardness.value, pending.amount), cost };
    block.remaining = block.amount - block.applied;
    rewriteHitPointUpdates(actor, block.amount, updates, block.applied);
    if (options.midi) options.midi.amount = block.remaining;
    ensureBlockUpdate(updates, block);
    const result = await wrapped(updates, options);
    if (result) await postBlock(actor, shield, block);
    return result;
  });
}

function restoreUnblockedDamage(actor, updates, amount, absorbed) {
  if (absorbed <= 0) return;
  const hp = actor.system.attributes.hp;
  const originalTempLoss = Math.min(hp.temp, Math.max(0, amount));
  const fullAmount = amount + absorbed;
  const tempLoss = Math.min(hp.temp, Math.max(0, fullAmount));
  const originalHP = hp.value - amount + originalTempLoss;
  const fullHP = hp.value - fullAmount + tempLoss;
  // Сохраняем сторонние поправки, когда исходное обновление не было ограничено пределом ОЗ.
  const oldHP = number(updates["system.attributes.hp.value"], hp.value);
  const hpDelta = hp.value - oldHP;
  const max = hp.value + number(hp.damage);
  const adjustment = oldHP - clamp(originalHP, 0, max);
  updates["system.attributes.hp.value"] = clamp(fullHP + adjustment, 0, max);
  const oldTemp = number(updates["system.attributes.hp.temp"], hp.temp);
  if (oldTemp <= hp.temp - originalTempLoss) updates["system.attributes.hp.temp"] = Math.max(0, oldTemp - tempLoss + originalTempLoss);
}
function ensureBlockUpdate(updates, block) {
  // Нулевой остаток не меняет ОЗ. Маркер гарантирует реальное обновление и его результат,
  // сохраняя возможность отмены preUpdateActor и защиту от повторной карточки.
  if (block.remaining === 0) updates[`flags.${MODULE_ID}.lastBlock`] = block.id ?? foundry.utils.randomID();
}

async function repairShield(shield, amount) {
  if (!isShield(shield)) return;
  const data = getShieldData(shield);
  if (data.destroyed && !setting("repairDestroyed")) {
    ui.notifications.warn(t("Notify.CannotRepairDestroyed"));
    return;
  }
  const repair = Math.max(0, number(amount));
  if (!repair) return;
  const hp = clamp(data.hp + repair, 0, data.maxHP);
  const state = {
    ...shield.getFlag(MODULE_ID, STATE_FLAG),
    hp,
    broken: hp > 0 && hp <= data.brokenThreshold,
    destroyed: hp <= 0,
    lastRepair: repair,
    updatedAt: Date.now()
  };
  const equip = data.destroyed
    ? hp > 0 && setting("reequipAfterDestroyedRepair")
    : data.broken && !state.broken && setting("reequipAfterRepair");
  await updateShieldState(shield, state, { equip });
  if (setting("createChatCards")) {
    await ChatMessage.create({
      content: `<section class="${MODULE_ID}-card"><header><img src="${esc(shield.img)}" alt=""><strong>${t("Repair.Title")}</strong></header>
      <p>${t("Repair.Card", { shield: esc(shield.name), repair, hp, maxHP: data.maxHP })}</p></section>`,
      speaker: ChatMessage.getSpeaker({ actor: shield.actor })
    });
  }
}

async function openRepairDialog(shield) {
  const data = getShieldData(shield);
  const DialogV2 = dialogV2();
  const amount = await DialogV2.wait({
    window: { title: t("Repair.Title") },
    content: `<p>${t("Repair.Prompt", { shield: esc(shield.name), hp: data.hp, maxHP: data.maxHP })}</p>
      <fieldset><label>${t("Repair.Amount")} <input type="number" name="amount" min="0" step="1" value="0" autofocus></label></fieldset>`,
    buttons: [
      { action: "repair", label: t("Repair.Use"), icon: "fa-solid fa-hammer", default: true,
        callback: (_event, button) => number(button.form.elements.amount.value) },
      { action: "cancel", label: t("Common.Cancel") }
    ],
    close: () => null
  });
  if (amount !== null && amount !== "cancel") await repairShield(shield, amount);
}

async function manualShieldBlock(actor, shield = getEquippedShield(actor)) {
  if (!shield) return ui.notifications.warn(t("Notify.NoEquippedShield"));
  const data = getShieldData(shield);
  if (!canBlock(actor, shield, data)) return ui.notifications.warn(t("Notify.CannotBlock"));
  const hardness = await prepareHardness(data.hardness, actor);
  if (hardness === null) return;
  const cost = blockResource();
  const DialogV2 = dialogV2();
  const result = await DialogV2.wait({
    window: { title: t("Block.ManualTitle") },
    content: `<p>${t("Block.ManualPrompt", { shield: esc(shield.name), hardness: esc(hardnessDisplay(hardness)) })}</p>
      <fieldset><label>${t("Block.Damage")} <input type="number" name="damage" min="0" step="1" value="0" autofocus></label>
      <label>${t("Block.AttackKind")} <select name="attackKind">${["unknown", "mwak", "rwak", "msak", "rsak", "spell", "other"].map(key => `<option value="${key}">${t(`AttackKind.${key}`)}</option>`).join("")}</select></label></fieldset>`,
    buttons: [
      { action: "block", label: t("Block.Use"), icon: "fa-solid fa-shield-halved", default: true,
        callback: (_event, button) => ({ damage: number(button.form.elements.damage.value), kind: button.form.elements.attackKind.value }) },
      { action: "cancel", label: t("Common.Cancel") }
    ],
    close: () => null
  });
  if (!result || result === "cancel" || result.damage <= 0) return;
  if (cost !== blockResource() || !canBlock(actor, shield)) return ui.notifications.warn(t("Notify.CannotBlock"));
  if (!allowsAttack(getShieldData(shield), result.kind)) return ui.notifications.warn(t("Notify.AttackNotAllowed"));
  const resolvedHardness = await resolveHardness(hardness, actor);
  if (resolvedHardness === null) return;
  await publishHardnessRoll(actor, shield, resolvedHardness);
  const damage = result.damage;
  const applied = Math.min(resolvedHardness.value, damage);
  const block = { actorUuid: actor.uuid, shieldUuid: shield.uuid, amount: damage, hardness: resolvedHardness.value, applied,
    remaining: damage - applied, cost };
  await actor.applyDamage(block.remaining, { ignore: true, [MODULE_ID]: { skipInterception: true } });
  await postBlock(actor, shield, block);
}

async function rollShieldBash(actor, shield = getEquippedShield(actor)) {
  if (!actor || !isEquippedShield(shield)) return ui.notifications.warn(t("Notify.NoEquippedShield"));
  const data = getShieldData(shield);
  if (!data.enabled || data.broken || data.destroyed) return ui.notifications.warn(t("Notify.CannotBlock"));
  const activityId = "povisShieldBash1";
  const itemData = {
    name: t("Bash.Attack", { shield: shield.name }), type: "weapon", img: shield.img,
    flags: { [MODULE_ID]: { bashShieldUuid: shield.uuid } },
    system: {
      type: { value: "improv" }, equipped: true, quantity: 1, weight: { value: 0, units: "lb" },
      proficient: data.bashProficient ? 1 : 0,
      activities: { [activityId]: {
        _id: activityId, type: "attack", name: t("Menu.bash"),
        activation: { type: "action", value: 1 },
        attack: { ability: "str", bonus: String(data.bashAttackBonus), type: { value: "melee", classification: "weapon" } },
        range: { value: 5, units: "ft" }, target: { affects: { type: "creature", count: "1" }, template: { type: "" } },
        damage: { includeBase: false, parts: [{ custom: { enabled: true, formula: data.bashDamage }, types: [data.bashDamageType] }] }
      } }
    }
  };
  // Сохраняем предмет для разрешения UUID карточек Midi и повторных бросков.
  let weapon = actor.items.find(item => item.getFlag(MODULE_ID, "bashShieldUuid") === shield.uuid);
  if (weapon) await weapon.update(itemData);
  else [weapon] = await actor.createEmbeddedDocuments("Item", [itemData]);
  const activity = weapon.system.activities.get(activityId);
  if (midiAPI()?.completeActivityUse) return midiAPI().completeActivityUse(activity, {}, {}, {});
  return activity.use();
}

function checkLinkedShieldBash(activity) {
  const weapon = activity?.item;
  const uuid = weapon?.getFlag?.(MODULE_ID, "bashShieldUuid");
  if (!uuid) return;
  const shield = weapon.actor?.items?.find(item => item.uuid === uuid);
  if (isEquippedShield(shield)) {
    const data = getShieldData(shield);
    if (data.enabled && !data.broken && !data.destroyed) return;
  }
  ui.notifications.warn(t("Notify.CannotBash"));
  return false;
}

function getTowerCoverEffect(actor, shield) {
  return actor?.effects.find(effect => effect.getFlag(MODULE_ID, COVER_FLAG)?.shieldUuid === shield.uuid);
}

function effectController(actor) {
  const activeGM = game.users.activeGM;
  if (activeGM) return activeGM;
  const ownerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  return game.users.find(user => user.active && actor.testUserPermission(user, ownerLevel))
    ?? game.users.find(user => user.active)
    ?? game.user;
}

function getTowerMovementEffects(actor, shield) {
  return actor.effects.filter(effect => effect.getFlag(MODULE_ID, TOWER_MOVEMENT_FLAG)?.shieldUuid === shield.uuid);
}

async function syncTowerShieldMovement(shield, deleted = false) {
  const actor = shield?.actor;
  if (!actor || !game.users || effectController(actor)?.id !== game.user.id) return;

  const config = isShield(shield) ? getShieldData(shield) : null;
  const shouldApply = Boolean(!deleted && config?.towerShield && isEquippedShield(shield));

  for (const effect of actor.effects.filter(item => item.getFlag(MODULE_ID, COVER_FLAG)?.shieldUuid === shield.uuid)) {
    const changes = effect.system?.changes ?? [];
    const filtered = changes.filter(change => change.key !== "system.attributes.movement.bonus");
    if (filtered.length !== changes.length) await effect.update({ "system.changes": filtered });
  }

  const movementEffects = getTowerMovementEffects(actor, shield);
  if (!shouldApply) {
    const ids = movementEffects.map(effect => effect.id).filter(Boolean);
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    return;
  }

  const changes = [{
    key: "system.attributes.movement.bonus",
    mode: CONST.ACTIVE_EFFECT_MODES.ADD,
    value: String(config.towerCoverMovementBonus),
    priority: 20
  }];
  const [effect, ...duplicates] = movementEffects;
  if (effect) {
    if (JSON.stringify(effect.system?.changes ?? []) !== JSON.stringify(changes)) {
      await effect.update({ "system.changes": changes });
    }
  } else {
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: t("Notify.TowerMovementEffect", { shield: shield.name }),
      img: shield.img,
      origin: shield.uuid,
      disabled: false,
      type: "base",
      system: { changes },
      flags: { [MODULE_ID]: { [TOWER_MOVEMENT_FLAG]: { shieldUuid: shield.uuid } } }
    }]);
  }
  const duplicateIds = duplicates.map(item => item.id).filter(Boolean);
  if (duplicateIds.length) await actor.deleteEmbeddedDocuments("ActiveEffect", duplicateIds);
}

function coverActionTracker(actor) {
  const cost = setting("coverActionCost");
  if (cost === "none") return null;
  const api = midiAPI();
  const bonus = cost === "bonus";
  const hasUsed = bonus ? api?.hasUsedBonusAction : api?.hasUsedAction;
  const setUsed = bonus ? api?.setBonusActionUsed : api?.setActionUsed;
  if (typeof hasUsed !== "function" || typeof setUsed !== "function") return null;
  return {
    hasUsed: () => hasUsed.call(api, actor),
    setUsed: () => setUsed.call(api, actor)
  };
}

async function takeCoverWithTowerShield(actor, shield = getEquippedShield(actor)) {
  if (!setting("towerCoverEnabled")) return;
  if (!isEquippedShield(shield)) return ui.notifications.warn(t("Notify.NoEquippedShield"));
  const data = getShieldData(shield);
  if (!data.towerShield) return ui.notifications.warn(t("Notify.NotTowerShield"));
  const existing = getTowerCoverEffect(actor, shield);
  if (existing) {
    await existing.delete();
    return;
  }
  const tracker = coverActionTracker(actor);
  const cost = setting("coverActionCost");
  const combat = game.combat?.started ? game.combat : null;
  const paid = actor.getFlag(MODULE_ID, COVER_PAYMENT_FLAG);
  const alreadyPaid = paid?.shieldUuid === shield.uuid && paid.cost === cost && paid.combatId === (combat?.id ?? null);
  if (!alreadyPaid && tracker?.hasUsed()) return ui.notifications.warn(t("Notify.CoverActionUsed", {
    action: t(`Settings.coverActionCost.${cost === "bonus" ? "Bonus" : "Action"}`)
  }));
  const bonus = data.towerCoverACBonus;
  // После обработки длительностей Foundry остаток укрытия снимается в combatTurnChange.
  const duration = game.combat?.started ? { value: 1, units: "rounds", expiry: null } : {};
  const effects = await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: t("Cover.EffectName", { shield: shield.name }),
    img: shield.img || "icons/svg/shield.svg",
    showIcon: CONST.ACTIVE_EFFECT_SHOW_ICON.ALWAYS,
    origin: shield.uuid,
    disabled: false,
    duration,
    type: "base",
    system: { changes: [
      { key: "system.attributes.ac.bonus", mode: CONST.ACTIVE_EFFECT_MODES.ADD, value: String(bonus), priority: 20 },
      { key: "system.abilities.dex.save.roll.bonus", mode: CONST.ACTIVE_EFFECT_MODES.ADD, value: String(data.towerCoverDexSaveBonus), priority: 20 }
    ] },
    flags: { [MODULE_ID]: { [COVER_FLAG]: { shieldUuid: shield.uuid } } }
  }]);
  try {
    if (tracker && !alreadyPaid) {
      await tracker.setUsed();
      await actor.setFlag(MODULE_ID, COVER_PAYMENT_FLAG, {
        shieldUuid: shield.uuid, cost, combatId: combat?.id ?? null,
        round: combat?.round ?? null, combatantId: combat?.combatant?.id ?? null
      });
    }
  } catch (error) {
    const ids = effects?.map(effect => effect.id).filter(Boolean) ?? [];
    if (ids.length) await actor.deleteEmbeddedDocuments("ActiveEffect", ids);
    throw error;
  }
  ui.notifications.info(t("Notify.Cover", {
    bonus, dexBonus: data.towerCoverDexSaveBonus
  }));
}

async function clearTowerCoverAtTurnStart(combat, previous, current) {
  if (!combat.started || !previous || !current?.combatantId) return;
  if (current.round < previous.round || (current.round === previous.round && current.turn <= previous.turn)) return;
  const actor = combat.combatant?.actor;
  if (!actor || combat.combatant.id !== current.combatantId || effectController(actor)?.id !== game.user.id) return;
  return queueTowerCoverCleanup(actor, async () => {
    if (combat.round !== current.round || combat.combatant?.id !== current.combatantId) return;
    const paid = actor.getFlag(MODULE_ID, COVER_PAYMENT_FLAG);
    if (paid && (paid.combatId !== combat.id || paid.round !== current.round || paid.combatantId !== current.combatantId)) {
      await actor.unsetFlag(MODULE_ID, COVER_PAYMENT_FLAG);
    }
    // Foundry завершил пакетное удаление. Маркер мог остаться после ошибки в старой версии модуля.
    const bonusMarker = actor.effects.get?.("dnd5ebonusaction");
    const reset = midiActionFlags(actor)?.bonusActionsReset;
    if (setting("coverActionCost") === "bonus" && bonusMarker?.duration?.expiry === "targetStart"
      && (!reset || ["eachTurn", "onTurnStart"].includes(reset))) {
      await midiAPI()?.removeBonusActionUsed?.(actor, true);
    }
    await deleteTowerCoverEffects(actor);
  });
}

async function clearTowerCoverOnMove(token, movement) {
  if (!setting("towerCoverCancelOnMove") || !token.actor) return;
  const actor = token.actor;
  if (effectController(actor)?.id !== game.user.id) return;
  const grid = token.parent?.grid;
  if (!grid || grid.isGridless || !movement?.origin) return;
  let previous = grid.getOffset(movement.origin);
  for (const point of movement.passed?.waypoints ?? []) {
    const cell = grid.getOffset(point);
    if (point.action === "walk" && (cell.i !== previous.i || cell.j !== previous.j)) {
      await queueTowerCoverCleanup(actor, () => deleteTowerCoverEffects(actor));
      return;
    }
    previous = cell;
  }
}

async function deleteTowerCoverEffects(actor) {
  for (const effect of actor.effects.filter(entry => entry.getFlag(MODULE_ID, COVER_FLAG))) {
    try {
      await actor.deleteEmbeddedDocuments("ActiveEffect", [effect.id]);
    } catch (error) {
      if (error?.message !== `ActiveEffect "${effect.id}" does not exist!`) throw error;
      debug("Эффект укрытия уже завершён", { effectId: effect.id });
    }
  }
}

async function configureShield(shield) {
  if (!isShield(shield) || !canConfigureShield(shield)) return;
  const data = getShieldData(shield);
  const DialogV2 = dialogV2();
  const result = await DialogV2.wait({
    window: { title: t("Config.Title", { shield: shield.name }) },
    position: { width: 460 },
    classes: ["dialog", `${MODULE_ID}-templates-dialog`, `${MODULE_ID}-template-editor`],
    render: (_event, app) => {
      const select = app.element.querySelector('select[name="preset"]');
      const fields = select?.form.elements;
      const syncHP = () => {
        fields.hp.max = Math.max(1, number(fields.maxHP.value, 1));
        if (fields.hp.value && fields.hp.valueAsNumber > Number(fields.hp.max)) fields.hp.value = fields.hp.max;
      };
      fields?.maxHP.addEventListener("change", syncHP);
      select?.addEventListener("change", () => {
        const preset = presetValues(select.value);
        select.form.dataset.shieldTemplateApplied = "true";
        if (!preset) return;
        for (const key of ["hardness", "maxHP", "brokenThreshold", "acBonus"]) select.form.elements[key].value = preset[key];
        syncHP();
        select.form.elements.towerShield.checked = preset.towerShield;
        for (const key of Object.keys(COVER_BONUS_SETTINGS)) {
          const field = select.form.elements[key];
          if (field) field.value = preset[key] ?? "";
        }
        select.form.elements.towerCoverMovementBonus.value = preset.towerCoverMovementBonus;
        for (const [key, value] of Object.entries(shieldBlockRules(shield, preset))) {
          select.form.elements[key].checked = value;
          if (key === "blockSpellAttacks") select.form.elements[key].disabled = spellBlockLocked(shield);
        }
        for (const [key, value] of Object.entries(bashValues(preset))) {
          const field = select.form.elements[key];
          if (field) field[key === "bashProficient" ? "checked" : "value"] = value;
        }
      });
    },
    content: `<section class="${MODULE_ID}-config">
      <p class="hint">${t("Config.Hint")}</p>
      <fieldset><legend>${t("Config.ShieldStats")}</legend>
        <label>${t("Config.Preset")} <select name="preset">
          ${["auto", "buckler", "wood", "steel", "tower", "custom", ...shieldTemplates().map(entry => `template:${entry.id}`), ...(data.preset.startsWith("template:") && !presetValues(data.preset) ? [data.preset] : [])].map(key => `<option value="${esc(key)}" ${data.preset === key ? "selected" : ""}>${esc(presetLabel(shield, key))}</option>`).join("")}
        </select></label>
        <label>${t("Config.Hardness")} <input type="text" name="hardness" value="${esc(data.hardness)}"></label>
        <label>${t("Config.MaxHP")} <input type="number" name="maxHP" min="1" step="1" value="${data.maxHP}"></label>
        <label>${t("Config.CurrentHP")} <input type="number" name="hp" min="0" max="${data.maxHP}" step="1" value="${data.hp}" required></label>
        <label>${t("Config.BrokenThreshold")} <input type="number" name="brokenThreshold" min="0" step="1" value="${data.brokenThreshold}"></label>
        <label>${t("Config.ACBonus")} <input type="number" name="acBonus" min="0" step="1" value="${data.acBonus}"></label>
        <label class="checkbox"><input type="checkbox" name="enabled" ${data.enabled ? "checked" : ""}> ${t("Config.Enabled")}</label>
        <label class="checkbox"><input type="checkbox" name="syncAC" ${setting("acIntegration") === "sync" ? "checked" : ""}> ${t("Config.SyncAC")}</label>
        <label class="checkbox"><input type="checkbox" name="towerShield" ${data.towerShield ? "checked" : ""}> ${t("Config.TowerShield")}</label>
        ${coverBonusFields(data.coverOverrides)}
        <label>${t("Config.CoverMovementBonus")} <input type="number" name="towerCoverMovementBonus" step="1" value="${data.towerCoverMovementBonus}"></label>
      </fieldset>
      ${blockRuleFields(data)}
      ${bashFields(data)}
    </section>`,
    buttons: [
      { action: "save", label: t("Common.Save"), icon: "fa-solid fa-floppy-disk", default: true,
        callback: (_event, button) => readShieldConfigForm(button.form) },
      { action: "cancel", label: t("Common.Cancel") }
    ],
    close: () => null
  });
  if (!result || result === "cancel" || !canConfigureShield(shield)) return;
  const submitted = { ...data, ...result };
  const changedPreset = submitted.preset !== data.preset && submitted.preset !== "custom" && submitted.preset !== "auto";
  const selectedPreset = changedPreset && !submitted.templateApplied ? presetValues(submitted.preset) : null;
  let enteredHardness;
  try { enteredHardness = parseHardness(submitted.hardness); }
  catch (error) { ui.notifications.warn(error.message); return; }
  const config = {
    preset: submitted.preset,
    templateName: submitted.preset.startsWith("template:") ? presetLabel(shield, submitted.preset) : "",
    ...shieldBlockRules(shield, selectedPreset ?? submitted),
    hardness: selectedPreset?.hardness ?? enteredHardness,
    maxHP: Math.max(1, Math.floor(selectedPreset?.maxHP ?? number(submitted.maxHP, data.maxHP))),
    brokenThreshold: Math.max(0, selectedPreset?.brokenThreshold ?? number(submitted.brokenThreshold, data.brokenThreshold)),
    acBonus: Math.max(0, selectedPreset?.acBonus ?? number(submitted.acBonus, data.acBonus)),
    towerShield: selectedPreset?.towerShield ?? submitted.towerShield,
    ...Object.fromEntries(Object.keys(COVER_BONUS_SETTINGS).map(key =>
      [key, optionalCoverBonus(selectedPreset ? selectedPreset[key] :
        Object.hasOwn(result, key) ? result[key] : data.coverOverrides[key])])),
    towerCoverMovementBonus: selectedPreset?.towerCoverMovementBonus ?? submitted.towerCoverMovementBonus,
    ...bashValues(selectedPreset ?? submitted)
  };
  const previous = shield.getFlag(MODULE_ID, CONFIG_FLAG) ?? {};
  // Сохранение других параметров не превращает значение мира в индивидуальный выбор.
  if (submitted.enabled !== data.enabled) config.enabled = submitted.enabled;
  else if (typeof previous.enabled === "boolean") config.enabled = previous.enabled;
  if (spellBlockLocked(shield)) {
    // Не сохраняем вынужденный запрет как ручной выбор: при добавлении mgc нужен магический default.
    // Уже сохранённое предпочтение (либо выбранный шаблон) сохраняется, но не обходит ограничение.
    const preference = (changedPreset || submitted.templateApplied) ? presetValues(submitted.preset) ?? previous : previous;
    if (typeof preference.blockSpellAttacks === "boolean") config.blockSpellAttacks = preference.blockSpellAttacks;
    else delete config.blockSpellAttacks;
  }
  config.brokenThreshold = Math.min(config.brokenThreshold, config.maxHP);
  await shield.setFlag(MODULE_ID, CONFIG_FLAG, config);
  const currentState = shield.getFlag(MODULE_ID, STATE_FLAG);
  const latestHP = number(currentState?.hp, result.hp === undefined ? config.maxHP : data.hp);
  const enteredHP = number(result.hp, data.hp);
  const hp = clamp(Math.floor(enteredHP !== data.hp ? enteredHP : latestHP), 0, config.maxHP);
  const broken = hp > 0 && hp <= config.brokenThreshold;
  const destroyed = hp === 0;
  if (!currentState || hp !== currentState.hp || broken !== currentState.broken || destroyed !== currentState.destroyed) {
    const restoredFromDestruction = latestHP === 0 && hp > 0;
    await updateShieldState(shield, { ...currentState, hp, broken, destroyed, updatedAt: Date.now() }, {
      equip: restoredFromDestruction && setting("reequipAfterDestroyedRepair")
    });
    if (!restoredFromDestruction && (broken || destroyed) && (data.hp !== hp || (!data.broken && !data.destroyed))) {
      if (shouldUnequipShield({ broken, destroyed }) && shield.system.equipped) await shield.update({ "system.equipped": false });
      await getTowerCoverEffect(shield.actor, shield)?.delete();
    }
  }
  if (submitted.syncAC) await shield.update({ "system.armor.value": config.acBonus });
  ui.notifications.info(t("Notify.Saved", { shield: shield.name }));
}

function readShieldConfigForm(form) {
  const el = form.elements;
  return {
    ...readBlockRules(form),
    templateApplied: form.dataset?.shieldTemplateApplied === "true",
    preset: el.preset.value,
    enabled: el.enabled.checked,
    towerShield: el.towerShield.checked,
    ...readCoverBonuses(el),
    towerCoverMovementBonus: number(el.towerCoverMovementBonus.value, -5),
    hardness: el.hardness.value,
    maxHP: number(el.maxHP.value, 1),
    hp: el.hp?.value === "" || !el.hp ? undefined : number(el.hp.value),
    brokenThreshold: number(el.brokenThreshold.value),
    acBonus: number(el.acBonus.value),
    bashAttackBonus: number(el.bashAttackBonus.value),
    bashDamage: el.bashDamage.value,
    bashDamageType: el.bashDamageType.value,
    bashProficient: el.bashProficient.checked,
    syncAC: el.syncAC.checked
  };
}

function coverBonusFields(overrides) {
  return Object.entries(COVER_BONUS_SETTINGS).map(([key, world]) =>
    `<label>${t(key === "towerCoverACBonus" ? "Config.CoverACBonus" : "Config.CoverDexSaveBonus")}
      <input type="number" name="${key}" step="1" value="${esc(overrides[key] ?? "")}"
        placeholder="${esc(t("Config.CoverWorldDefault", { value: number(setting(world), 2) }))}">
    </label>`).join("");
}

function readCoverBonuses(elements) {
  return Object.fromEntries(Object.keys(COVER_BONUS_SETTINGS).map(key => [key, optionalCoverBonus(elements[key]?.value)]));
}

async function openShieldMenu(actor, selectedShield) {
  const shield = selectedShield ?? getActorShield(actor);
  if (!shield) return ui.notifications.warn(t("Notify.NoShield"));
  const data = getShieldData(shield);
  const DialogV2 = dialogV2();
  const actions = actor && !data.destroyed ? ["block", "repair", "bash"] : ["repair"];
  if (actor && data.towerShield && setting("towerCoverEnabled")) actions.push("cover");
  const result = await DialogV2.wait({
    window: { title: t("Menu.Title") },
    content: `<section class="${MODULE_ID}-menu"><img src="${esc(shield.img)}" alt="">
      <div><p><strong>${esc(shield.name)}</strong></p><p>${t("Menu.Stats", data)}</p><p>${shield.system.equipped ? t("Menu.Equipped") : t("Menu.NotEquipped")}</p></div></section>`,
    buttons: actions.map(action => ({ action, label: t(`Menu.${action}`), icon: MENU_ICONS[action] })),
    close: () => null
  });
  if (result === "block") return manualShieldBlock(actor, shield);
  if (result === "repair") return openRepairDialog(shield);
  if (result === "bash") return rollShieldBash(actor, shield);
  if (result === "cover") return takeCoverWithTowerShield(actor, shield);
}

const MENU_ICONS = Object.freeze({
  block: "fa-solid fa-shield-halved",
  repair: "fa-solid fa-hammer",
  bash: "fa-solid fa-hand-fist",
  cover: "fa-solid fa-person-shelter"
});

function addShieldContextOption(item, options) {
  if (!isShield(item) || !item.isOwner || item.compendium?.locked || !Array.isArray(options)) return;
  options.push({
    label: t("Menu.ButtonTooltip"),
    icon: "fa-solid fa-shield-halved fa-fw",
    group: "actions",
    onClick: () => openShieldMenu(item.actor, item)
  });
}

function htmlRoot(html, app) {
  // nodeType подходит и для листов в отдельных окнах Foundry v14.
  return [app?.element, html, html?.[0], app?.element?.[0]]
    .find(element => element?.nodeType === 1) ?? null;
}

function addSheetButton(app, html) {
  const item = app?.document ?? app?.item;
  const root = htmlRoot(html, app);
  if (!root) return;
  // Удаляем кнопки старой реализации, в том числе после смены типа предмета.
  root.querySelectorAll(`[data-${MODULE_ID}-config], [data-${MODULE_ID}-menu]`).forEach(el => el.remove());
  if (!isShield(item) || !item.isOwner || item.compendium?.locked) return;
  const header = root.querySelector(".window-header, .sheet-header");
  if (!header) return;
  const button = root.ownerDocument.createElement("button");
  button.type = "button";
  button.className = "header-control icon fa-solid fa-shield-halved";
  button.setAttribute(`data-${MODULE_ID}-menu`, "true");
  button.setAttribute("data-tooltip", t("Menu.ButtonTooltip"));
  button.setAttribute("aria-label", t("Menu.ButtonTooltip"));
  button.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    openShieldMenu(item.actor, item);
  });
  header.append(button);
}

/** Содержимое вкладки щита в листе предмета. */
function getShieldStatusMarkup(shield, controls = true) {
  const data = getShieldData(shield);
  const actor = shield.actor;
  const status = data.destroyed ? t("State.Destroyed") : data.broken ? t("State.Broken") : t("Sheet.Ready");
  const statusClass = data.destroyed ? "destroyed" : data.broken ? "broken" : "ready";
  const block = !setting("enabled") ? t("Sheet.BlockWorldDisabled")
    : actor && shieldBlockBanned(actor) ? t("Sheet.BlockBanned")
      : !data.enabled ? t("Sheet.BlockDisabled")
      : data.destroyed ? t("State.Destroyed")
        : data.broken && !setting("allowBrokenBlock") ? t("State.Broken")
          : !actor ? t("Sheet.BlockNoActor")
            : !isEquippedShield(shield) ? t("Sheet.BlockUnequipped")
              : canBlock(actor, shield, data) ? t("Sheet.BlockReady") : t("Sheet.BlockUnavailable");
  const hpPercent = Math.round((data.hp / data.maxHP) * 100);
  const thresholdPercent = Math.min(100, Math.max(0, data.brokenThreshold / data.maxHP * 100));
  const ruleValue = key => `<b class="rule-value ${data[key] ? "yes" : "no"}">${data[key] ? t("Sheet.Yes") : t("Sheet.No")}</b>`;
  const coverDetails = data.towerShield && setting("towerCoverEnabled")
    ? `<span class="numeric-value">${data.towerCoverACBonus >= 0 ? "+" : ""}${data.towerCoverACBonus}</span> ${t("Sheet.ACBonus")}, <span class="numeric-value">${data.towerCoverDexSaveBonus >= 0 ? "+" : ""}${data.towerCoverDexSaveBonus}</span> ${t("Sheet.CoverDexBonus")}`
    : `<span class="inactive-value">${t("Sheet.Inactive")}</span>`;
  const movementDetails = data.towerShield
    ? `<span class="numeric-value movement-penalty">${data.towerCoverMovementBonus}</span>`
    : `<span class="inactive-value">${t("Sheet.Inactive")}</span>`;
  const armor = actor?.system?.attributes?.ac;
  const prepared = Number.isFinite(armor?.shield);
  const contributes = prepared && isEquippedShield(shield) && armor.equippedShield?.uuid === shield.uuid
    && armor.calc !== "flat" && !Number.isFinite(armor.override);
  const withoutShield = armor?.base + armor?.bonus + armor?.cover;
  const baseAC = shieldArmorBonus(shield, data);
  const shieldAC = data.enabled && setting("enabled")
    ? degradedShieldAC(baseAC, data, setting("shieldACDegradation")) : baseAC;
  const shownAC = contributes
    ? Math.max(0, Math.min(armor.shield, Number.isFinite(withoutShield) && Number.isFinite(armor.value)
      ? armor.value - Math.max(number(armor.min), withoutShield) : armor.shield))
    : shieldAC;
  const penalty = Math.max(0, baseAC - shieldAC);
  return `<div class="status-heading">
      <h2 class="shield-name">${esc(presetLabel(shield, data.preset))}</h2>
    </div>
    <div class="status-strip">
      <div><span>${t("Sheet.Block")}</span><b class="block">${esc(block)}</b></div>
      <div><span>${t("Sheet.Mechanics")}</span><strong class="mechanics-state ${data.enabled && setting("enabled") ? "ready" : "destroyed"}">${data.enabled && setting("enabled") ? t("Sheet.Active") : t("Sheet.Inactive")}</strong></div>
    </div>
    <div class="metrics">
      <div class="metric ac"><span>${t("Sheet.ActualAC")}</span><b>+${shownAC}</b>
        ${penalty ? `<small class="ac-degradation">${t("Sheet.ACDegradation", { amount: penalty })}</small>` : ""}
        ${actor && !contributes && (!isEquippedShield(shield) || prepared) ? `<small>${t("Sheet.ACNotApplied")}</small>` : ""}</div>
      <div class="metric hardness"><span>${t("Sheet.Hardness")}</span><b>${esc(data.hardness)}</b></div>
      <div class="metric threshold"><span>${t("Sheet.BrokenThreshold")}</span><b>${data.brokenThreshold}</b></div>
      <div class="metric hp">
        <div class="hp-summary">
          <span>${t("Sheet.Condition")}: <strong class="status ${statusClass}">${esc(status)}</strong></span>
          <span class="hp-count">${t("Sheet.HP")} ${data.hp} / ${data.maxHP}</span>
        </div>
        <div class="hp-bar ${statusClass}" role="meter" aria-label="${t("Sheet.HP")}" aria-valuemin="0" aria-valuemax="${data.maxHP}" aria-valuenow="${data.hp}">
          <i style="width: ${hpPercent}%"></i>${data.brokenThreshold > 0 ? `<span class="hp-threshold" style="left: ${thresholdPercent}%" title="${t("Sheet.BrokenThreshold")}: ${data.brokenThreshold}"></span>` : ""}
        </div>
      </div>
    </div>
    <details class="shield-details">
      <summary>${t("Sheet.Additional")}</summary>
      <div class="details-grid">
        <div class="rules-panel">
          <h3>${t("Sheet.BlockRulesTitle")}</h3>
          ${Object.keys(BLOCK_RULES).map(key => `<p>${t(`Sheet.BlockRules.${key}`)}: ${ruleValue(key)}</p>`).join("")}
        </div>
        <div class="bash-panel">
          <h3>${t("Sheet.Bash")}</h3>
          <span>${t("Sheet.BashDamage")}: <b class="damage-value">${esc(data.bashDamage)}</b> (${esc(damageTypeLabel(data.bashDamageType))})</span>
          <span>${t("Sheet.BashBonus")}: <b class="numeric-value">${data.bashAttackBonus >= 0 ? "+" : ""}${data.bashAttackBonus}</b></span>
          <span>${t("Sheet.BashProficiency")}: ${ruleValue("bashProficient")}</span>
          <span>${t("Sheet.Cover")}: <b>${coverDetails}</b></span>
          <span>${t("Sheet.TowerMovement")}: <b>${movementDetails}</b></span>
        </div>
      </div>
    </details>
    <p class="reaction-rule">${t("Settings.blockResource.Name")}: ${t(`Settings.blockResource.Choices.${blockResource()}`)}</p>
    ${controls && canConfigureShield(shield) ? `<footer><button type="button" class="${MODULE_ID}-configure always-interactive"><i class="fa-solid fa-gear"></i> ${t("Menu.configure")}</button></footer>` : ""}`;
}

function bindShieldStatusControls(panel, shield) {
  panel.querySelector(`.${MODULE_ID}-configure`)?.addEventListener("click", event => {
    event.preventDefault();
    event.stopPropagation();
    if (canConfigureShield(shield)) configureShield(shield);
  });
}

// PrimarySheetMixin управляет навигацией и частичной перерисовкой вкладок.
const SHIELD_SHEET_TAB = "povisShield";
const openShieldSheets = new Set();
let tidyRegistered = false;

function installTidyShieldTab(api) {
  if (tidyRegistered || !api?.registerItemContent || !api.models?.HtmlContent) return;
  api.registerItemContent(new api.models.HtmlContent({
    // Tidy передаёт корень листа в onRender. Панель сама находит вкладку описания.
    html: "",
    enabled: context => isShield(context.item ?? context.document),
    onRender: ({ app, element }) => renderShieldSheet(app, element)
  }), { types: ["equipment"] });
  tidyRegistered = true;
}

function installShieldSheetTab() {}
function prepareShieldSheetContext() {}

function installShieldSummary() {
  const cls = CONFIG.Item?.documentClass;
  if (!cls?.prototype?.getChatData) return;
  const wrapper = async function(wrapped, ...args) {
    const context = await wrapped(...args);
    if (isShield(this)) context.description = shieldSummaryMarkup(this) + (context.description ?? "");
    return context;
  };
  if (globalThis.libWrapper?.register) libWrapper.register(MODULE_ID, "CONFIG.Item.documentClass.prototype.getChatData", wrapper, "WRAPPER");
  else {
    const original = cls.prototype.getChatData;
    cls.prototype.getChatData = function(...args) { return wrapper.call(this, original.bind(this), ...args); };
  }
}

function shieldSummaryMarkup(shield) {
  return '<section class="' + MODULE_ID + '-status" data-shield-summary-uuid="' + esc(shield.uuid) + '">' + getShieldStatusMarkup(shield, false) + '</section>';
}

function updateShieldPanel(panel, shield, controls) {
  const expanded = Boolean(panel.querySelector(".shield-details[open]"));
  panel.innerHTML = getShieldStatusMarkup(shield, controls);
  panel.querySelector(".shield-details").toggleAttribute("open", expanded);
}

/** Обновляем только собственную разметку, сохраняя несохранённые поля формы. */
function renderShieldSheet(app, html) {
  const shield = app?.document ?? app?.item;
  const root = htmlRoot(html, app);
  if (!root) return;
  if (!isShield(shield)) {
    root.querySelectorAll(`[data-${MODULE_ID}-status], [data-${MODULE_ID}-overview]`).forEach(el => el.remove());
    openShieldSheets.delete(app);
    return;
  }
  openShieldSheets.add(app);
  const description = root.querySelector('[data-tab-contents-for="description"], section.tab[data-tab="description"], div.tab[data-tab="description"]');
  if (!description) return;
  let panel = root.querySelector('[data-' + MODULE_ID + '-status]');
  if (!panel) {
    panel = root.ownerDocument.createElement("section");
    panel.className = MODULE_ID + "-status";
    panel.setAttribute('data-' + MODULE_ID + '-status', "true");
  }
  if (panel.parentElement !== description) description.prepend(panel);
  updateShieldPanel(panel, shield, true);
  bindShieldStatusControls(panel, shield);

}

function refreshShieldSheets(document) {
  for (const panel of globalThis.document?.querySelectorAll("[data-shield-summary-uuid]") ?? []) {
    if (document?.documentName === "Item" && panel.dataset.shieldSummaryUuid !== document.uuid) continue;
    const item = globalThis.fromUuidSync?.(panel.dataset.shieldSummaryUuid);
    if (document?.documentName === "Actor" && item?.actor?.uuid !== document.uuid) continue;
    if (isShield(item)) updateShieldPanel(panel, item, false);
  }
  for (const app of openShieldSheets) {
    if (!app.rendered) { openShieldSheets.delete(app); continue; }
    const shield = app.document ?? app.item;
    if (document?.documentName === "Item" && shield?.uuid !== document.uuid) continue;
    if (document?.documentName === "Actor" && shield?.actor?.uuid !== document.uuid) continue;
    renderShieldSheet(app, app.element);
  }
}

function renderAnyApplication(app, html) {
  startBlockTimer(app);
  addSheetButton(app, html);
  if (isShield(app?.document ?? app?.item) || openShieldSheets.has(app)) renderShieldSheet(app, html);
}

function registerSettings() {
  const panelSettings = new Set([
    "allowPlayerConfiguration", "requireMagicalShield", "defaultMagicalSpellBlock", "defaultBlockRanged",
    "defaultBlockSpellAttacks", "defaultMeleeOnly", "defaultPreset", "defaultHardness", "defaultHP",
    "defaultBTPercent", "allowBrokenBlock", "blockResource", "syncMidiReaction", "globalBlockBan",
    "towerCoverEnabled", "towerCoverBonus", "towerCoverDexSaveBonus"
  ]);
  const register = (key, data) => game.settings.register(MODULE_ID, key, {
    name: t(`Settings.${key}.Name`), hint: t(`Settings.${key}.Hint`), scope: "world", config: true,
    ...(panelSettings.has(key) ? { onChange: () => refreshShieldSheets() } : {}), ...data
  });
  register("allowPlayerConfiguration", { type: Boolean, default: true });
  register("settingsPreset", { type: String, default: "custom", choices: {
    intended: t("Settings.settingsPreset.Intended"), custom: t("Settings.settingsPreset.Custom")
  }});
  register("showIncomingDamage", { type: Boolean, default: false });
  register("requireMagicalShield", { type: Boolean, default: false });
  register("defaultMagicalSpellBlock", { type: Boolean, default: true });
  register("blockTimeout", { type: Number, default: 15, range: { min: 1, max: 300, step: 1 } });
  register("blacklist", { type: Array, default: [], config: false });
  register("blacklistDisplay", { type: Object, default: {}, config: false });
  for (const [key, value] of Object.entries(BLOCK_RULES)) {
    register(`default${key[0].toUpperCase()}${key.slice(1)}`, { type: Boolean, default: value });
  }
  register("shieldTemplates", { type: Array, default: [], config: false, onChange: () => { refreshPresetChoices(); refreshShieldSheets(); } });
  for (const kind of ["damage", "break", "destroy"]) {
    register(kind + "SoundEnabled", { type: Boolean, default: false });
    register(kind + "Sound", { type: String, default: "", filePicker: "audio" });
    register(kind + "SoundVolume", { type: Number, default: 0.5, range: { min: 0, max: 1, step: 0.05 } });
  }
  registerTemplateMenu();
  registerBlacklistMenu();
  register("enabled", { type: Boolean, default: true, onChange: refreshShieldArmorClass });
  register("globalBlockBan", { type: Boolean, default: false, config: false });
  register("defaultShieldBlockPlayersOnly", { type: Boolean, default: false, onChange: refreshShieldArmorClass });
  register("debugLogging", { type: Boolean, default: false, scope: "client" });
  register("midiIntegration", { type: Boolean, default: true });
  register("syncMidiReaction", { type: Boolean, default: true });
  register("promptMode", { type: String, default: "ask", choices: {
    ask: t("Settings.promptMode.Ask"), automatic: t("Settings.promptMode.Automatic"), manual: t("Settings.promptMode.Manual")
  }});
  register("promptRecipient", { type: String, default: "owner", choices: {
    owner: t("Settings.promptRecipient.Owner"), gm: t("Settings.promptRecipient.GM"), applying: t("Settings.promptRecipient.Applying")
  }});
  register("blockResource", { type: String, default: "reaction", choices: {
    reaction: t("Settings.blockResource.Choices.reaction"), bonus: t("Settings.blockResource.Choices.bonus"),
    action: t("Settings.blockResource.Choices.action")
  }});
  register("hardnessRollMode", { type: String, default: "inline", choices: {
    inline: t("Settings.hardnessRollMode.Inline"), chat: t("Settings.hardnessRollMode.Chat")
  }});
  register("defaultPreset", { type: String, default: "auto", choices: defaultPresetChoices() });
  register("defaultHardness", { type: Number, default: 5, range: { min: 0, max: 100, step: 1 } });
  register("defaultHP", { type: Number, default: 20, range: { min: 1, max: 1000, step: 1 } });
  register("defaultBTPercent", { type: Number, default: 50, range: { min: 0, max: 100, step: 1 } });
  register("allowBrokenBlock", { type: Boolean, default: false });
  register("autoUnequipBroken", { type: Boolean, default: true });
  register("autoUnequipDestroyed", { type: Boolean, default: setting("autoUnequipBroken") });
  register("shieldACDegradation", { type: String, default: "off", onChange: refreshShieldArmorClass, choices: {
    off: t("Settings.shieldACDegradation.Choices.off"), minusOne: t("Settings.shieldACDegradation.Choices.minusOne"),
    half: t("Settings.shieldACDegradation.Choices.half"), proportional: t("Settings.shieldACDegradation.Choices.proportional")
  }});
  register("reequipAfterRepair", { type: Boolean, default: true });
  register("repairDestroyed", { type: Boolean, default: false });
  register("reequipAfterDestroyedRepair", { type: Boolean, default: true });
  register("acIntegration", { type: String, default: "sync", choices: {
    dnd: t("Settings.acIntegration.Dnd"), sync: t("Settings.acIntegration.Sync")
  }});
  register("towerCoverEnabled", { type: Boolean, default: true });
  register("towerCoverCancelOnMove", { type: Boolean, default: false });
  register("towerCoverBonus", { type: Number, default: 2, range: { min: 0, max: 20, step: 1 } });
  register("towerCoverDexSaveBonus", { type: Number, default: 2, range: { min: 0, max: 20, step: 1 } });
  register("coverActionCost", { type: String, default: "action", choices: {
    action: t("Settings.coverActionCost.Action"), bonus: t("Settings.coverActionCost.Bonus"), none: t("Settings.coverActionCost.None")
  }});
  register("createChatCards", { type: Boolean, default: true });
  register("chatCardDarkTheme", { type: Boolean, default: false, config: false });
  register("chatCardTheme", { type: String, default: setting("chatCardDarkTheme") ? "dark" : "light", choices: {
    light: t("Settings.chatCardTheme.Light"), dark: t("Settings.chatCardTheme.Dark"), classic: t("Settings.chatCardTheme.Classic"),
    parchment: t("Settings.chatCardTheme.Parchment")
  } });
  register("chatCardLayout", { type: String, default: "e", choices: {
    e: t("Settings.chatCardLayout.Ledger"), l: t("Settings.chatCardLayout.Flow")
  }});
}

Hooks.once("init", () => {
  registerSettings();
  CONFIG.queries ??= {};
  CONFIG.queries[BLOCK_QUERY] = ({ id, config }, context) => {
    const content = document.createElement("div");
    content.innerHTML = foundry.utils.cleanHTML(config.content, { user: context.user });
    return showBlockRequest({ id, config: {
      window: { title: String(config.window.title) }, position: { width: 420 },
      classes: ["dialog", `${MODULE_ID}-block-dialog`], content,
      buttons: [
        { action: "block", label: t("Block.Use"), icon: "fa-solid fa-shield-halved", default: true },
        { action: "pass", label: t("Block.Pass"), icon: "fa-solid fa-arrow-right" }
      ],
      rejectClose: false
    } }, context);
  };
  CONFIG.queries[BLOCK_CLOSE_QUERY] = closeBlockRequest;
});

Hooks.once("setup", installShieldSheetTab);

Hooks.once("ready", async () => {
  if (game.user.id === game.users.activeGM?.id && setting("chatCardTheme") === "no") {
    await game.settings.set(MODULE_ID, "chatCardTheme", "classic");
  }
});

Hooks.once("ready", async () => {
  if (!isDnd5e()) {
    ui.notifications.warn(t("Notify.WrongSystem"));
    return;
  }
  game.socket?.on(`module.${MODULE_ID}`, ({ shieldSound, sender } = {}) => {
    if (sender !== game.user.id && ["break", "destroy"].includes(shieldSound)) {
      void playShieldSounds(["damage", shieldSound], false);
    }
  });
  for (const actor of game.actors?.contents ?? game.actors ?? []) {
    for (const shield of actor.items ?? []) await syncTowerShieldMovement(shield);
  }
  patchApplyDamage();
  installShieldArmorClass();
  installShieldSummary();
  // Gambit регистрирует «Ярость маленького» в ready. Блок должен видеть уже изменённый урон.
  if (game.modules.get("gambits-premades")?.active) queueMicrotask(installMidiIntegration);
  else installMidiIntegration();
  installTidyShieldTab(game.modules.get("tidy5e-sheet")?.api);
  debug("Подключённые модули", Object.fromEntries(["midi-qol", "dae", "tidy5e-sheet", "cat", "chris-premades", "gambits-premades"].map(id => {
    const module = game.modules.get(id);
    return [id, { active: module?.active ?? false, version: module?.version }];
  })));
  game.modules.get(MODULE_ID).api = {
    getShieldData,
    getEquippedShield,
    configureShield,
    openShieldMenu,
    requestBlock: manualShieldBlock,
    toggleSelectedShieldBlockBan,
    toggleGlobalShieldBlockBan,
    repairShield,
    openRepairDialog,
    rollShieldBash,
    takeCoverWithTowerShield
  };
  // Псевдоним сохраняет работу макросов предыдущих версий.
  game.pf2eShieldAction = game.modules.get(MODULE_ID).api;
});

Hooks.on("dnd5e.preApplyDamage", onPreApplyDamage);
Hooks.on("dnd5e.preUseActivity", checkLinkedShieldBash);
Hooks.on("midi-qol.preItemRollV2", ({ workflow }) => checkLinkedShieldBash(workflow?.activity));
// CAT регистрирует обработчики в ready асинхронно; ставим блок после его модификаторов.
Hooks.on("catReady", installMidiIntegration);
// RollComplete вызывается после расчёта всех целей и ожидаемых preTargetDamageApplication.
Hooks.on("midi-qol.RollComplete", releaseMidiDamageDisplay);
Hooks.on("midi-qol.preDamageRoll", workflow => {
  if (midiDamageDisplays.get(workflow)?.phase === "released") midiDamageDisplays.delete(workflow);
});
Hooks.on("tidy5e-sheet.ready", installTidyShieldTab);
Hooks.on("combatTurnChange", clearTowerCoverAtTurnStart);
Hooks.on("combatTurnChange", resetShieldResourcesOnTurn);
Hooks.on("moveToken", clearTowerCoverOnMove);
Hooks.on("canvasReady", refreshShieldArmorClass);
Hooks.on("dae.addAutoFields", (addFields, { BooleanFormulaField } = {}) => {
  addFields([{ name: BLOCK_EFFECT_KEY, type: BooleanFormulaField ? new BooleanFormulaField() : undefined }]);
});
Hooks.on("deleteActiveEffect", effect => {
  if (effect.id === "dnd5ereaction000") refreshReactionDisplay(effect.parent);
});
function refreshShieldBlockEffect(effect, changes) {
  // «Нет реакций» действует даже без записей в system.changes.
  if (isNoReactionsEffect(effect) || changes?.system?.changes !== undefined
    || effect.system?.changes?.some(change => change.key === BLOCK_EFFECT_KEY)) {
    const actor = effect.parent?.actor ?? effect.parent;
    if (actor?.documentName === "Actor") refreshShieldSheets(actor);
  }
}
for (const hook of ["createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) Hooks.on(hook, refreshShieldBlockEffect);
Hooks.on("createItem", item => syncTowerShieldMovement(item));
Hooks.on("updateItem", item => syncTowerShieldMovement(item));
Hooks.on("deleteItem", item => syncTowerShieldMovement(item, true));
Hooks.on("renderItemSheet", addSheetButton);
Hooks.on("renderActorSheet", addSheetButton);
Hooks.on("renderApplication", renderAnyApplication);
Hooks.on("renderApplicationV2", renderAnyApplication);
Hooks.on("renderItemSheet5e", renderShieldSheet);
Hooks.on("dnd5e.prepareSheetContext", prepareShieldSheetContext);
Hooks.on("dnd5e.getItemContextOptions", addShieldContextOption);
Hooks.on("updateItem", refreshShieldSheets);
Hooks.on("updateActor", (actor, changes) => {
  const flags = changes?.flags?.[MODULE_ID] ?? {};
  const keys = [REACTION_FLAG, ...Object.values(BLOCK_RESOURCES).map(resource => resource.flag)];
  if (keys.some(key => Object.hasOwn(flags, key) || Object.hasOwn(flags, `-=${key}`))) refreshReactionDisplay(actor);
  else refreshShieldSheets(actor);
});
Hooks.on("updateCombat", () => refreshShieldSheets());
Hooks.on("deleteCombat", () => refreshShieldSheets());
Hooks.on("closeApplicationV2", app => openShieldSheets.delete(app));
Hooks.on("closeApplication", app => openShieldSheets.delete(app));

function canConfigureShield(shield) {
  return Boolean(shield?.isOwner && !shield.compendium?.locked && (game.user.isGM || setting("allowPlayerConfiguration")));
}
function shieldTemplates() { return setting("shieldTemplates") ?? []; }
function defaultPresetChoices() {
  return { ...Object.fromEntries(["auto", "buckler", "wood", "steel", "tower", "custom"].map(key => [key, t(`Preset.${key}`)])),
    ...Object.fromEntries(shieldTemplates().map(entry => [`template:${entry.id}`, entry.name])) };
}
function refreshPresetChoices() {
  const entry = game.settings.settings?.get(`${MODULE_ID}.defaultPreset`);
  if (entry) entry.choices = defaultPresetChoices();
}
function presetValues(key) {
  const preset = PRESETS[key] ?? shieldTemplates().find(entry => `template:${entry.id}` === key);
  return preset ? { ...COVER_TEMPLATE_DEFAULTS, ...preset } : undefined;
}
function presetLabel(shield, key) {
  return key.startsWith("template:") ? (presetValues(key)?.name ?? shield.getFlag(MODULE_ID, CONFIG_FLAG)?.templateName ?? t("Preset.custom")) : t(`Preset.${key}`);
}
function protectShieldConfiguration(item, changes, options, userId) {
  if (!isShield(item) || setting("allowPlayerConfiguration")) return;
  const user = game.users.get?.(userId) ?? (userId === game.user.id ? game.user : null);
  if (user?.isGM) return;
  const flatten = (object, prefix = "") => Object.entries(object ?? {}).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return value && typeof value === "object" && Object.keys(value).length ? flatten(value, path) : [path];
  });
  const prefix = `flags.${MODULE_ID}`;
  if (flatten(changes).some(path => path === `flags.-=${MODULE_ID}` || path === prefix || path === `${prefix}.-=config` || path === `${prefix}.config` || path.startsWith(`${prefix}.config.`))) {
    ui.notifications.warn(t("Notify.ConfigurationLocked")); return false;
  }
}
function validateShieldTemplate(input) {
  const result = { id: input.id || foundry.utils.randomID(), name: String(input.name ?? "").trim(), ...COVER_TEMPLATE_DEFAULTS,
    ...blockRules(input), ...bashValues(input), towerShield: input.towerShield === true };
  if (!result.name || result.name.length > 100) throw new Error(t("Templates.Invalid"));
  try { result.hardness = parseHardness(input.hardness); }
  catch { throw new Error(t("Templates.Invalid")); }
  for (const key of ["maxHP", "brokenThreshold", "acBonus", "towerCoverMovementBonus"]) {
    const value = Number(input[key] ?? COVER_TEMPLATE_DEFAULTS[key]);
    if (!Number.isFinite(value) || value < (key === "maxHP" ? 1 : key === "brokenThreshold" || key === "acBonus" ? 0 : -Infinity) || !Number.isInteger(value)) {
      throw new Error(t("Templates.Invalid"));
    }
    result[key] = value;
  }
  for (const key of Object.keys(COVER_BONUS_SETTINGS)) {
    const value = input[key];
    if (value != null && value !== "" && !Number.isInteger(Number(value))) throw new Error(t("Templates.Invalid"));
    result[key] = optionalCoverBonus(value);
  }
  if (result.brokenThreshold > result.maxHP) throw new Error(t("Templates.Invalid"));
  return result;
}
async function editShieldTemplate(id, { templates = shieldTemplates(), persist = true, defaults = {} } = {}) {
  if (!game.user.isGM) return;
  const entry = { ...COVER_TEMPLATE_DEFAULTS, ...(templates.find(value => value.id === id) ?? { name: "", ...presetValues("steel") }), ...defaults };
  const labels = { hardness: "Hardness", maxHP: "MaxHP", brokenThreshold: "BrokenThreshold", acBonus: "ACBonus",
    towerCoverMovementBonus: "CoverMovementBonus" };
  const result = await dialogV2().wait({
    window: { title: t("Templates.Title") },
    position: { width: 460 },
    classes: ["dialog", `${MODULE_ID}-templates-dialog`, `${MODULE_ID}-template-editor`],
    content: `<section class="${MODULE_ID}-config"><label>${t("Templates.Name")} <input name="name" value="${esc(entry.name)}" maxlength="100" required></label>
      ${Object.entries(labels).map(([key, label]) => `<label>${t(`Config.${label}`)} <input name="${key}" type="${key === "hardness" ? "text" : "number"}" step="1" ${key === "maxHP" ? 'min="1"' : key === "acBonus" ? 'min="0"' : ""} value="${esc(entry[key])}" required></label>`).join("")}
      <label class="checkbox"><input type="checkbox" name="towerShield" ${entry.towerShield ? "checked" : ""}> ${t("Config.TowerShield")}</label>
      ${coverBonusFields(entry)}
      ${blockRuleFields(entry)}${bashFields(entry)}</section>`,
    buttons: [{ action: "save", label: t("Common.Save"), callback: (_event, button) => ({ ...Object.fromEntries(["name", ...Object.keys(labels)].map(key => [key, button.form.elements[key].value])),
      towerShield: button.form.elements.towerShield.checked, ...readCoverBonuses(button.form.elements), ...readBlockRules(button.form), ...readBashFields(button.form) }) },
      { action: "cancel", label: t("Common.Cancel") }], rejectClose: false
  });
  if (!result || result === "cancel" || !game.user.isGM) return;
  try {
    const template = validateShieldTemplate({ ...result, id: entry.id });
    if (persist) await game.settings.set(MODULE_ID, "shieldTemplates", [...shieldTemplates().filter(value => value.id !== template.id), template]);
    return template;
  } catch (error) { ui.notifications.warn(error.message); }
}
function registerTemplateMenu() {
  if (!game.settings.registerMenu) return;
  class ShieldTemplateMenu extends foundry.applications.api.DialogV2 {
    static editDraft(id, templates, defaults) { return editShieldTemplate(id, { templates, persist: false, defaults }); }
    constructor(options = {}) {
      super({ ...options, window: { title: t("Templates.Title") },
        position: { width: 460 },
        classes: ["dialog", `${MODULE_ID}-templates-dialog`],
        content: `<p>${t("Templates.Hint")}</p><select name="template">${shieldTemplates().map(entry => `<option value="${esc(entry.id)}">${esc(entry.name)}</option>`).join("")}</select>`,
        buttons: [
          { action: "new", label: t("Templates.New"), callback: () => editShieldTemplate() },
          { action: "edit", label: t("Templates.Edit"), callback: (_event, button) => { const id = button.form.elements.template.value; if (id) return editShieldTemplate(id); } },
          { action: "delete", label: t("Templates.Delete"), callback: async (_event, button) => {
            if (!game.user.isGM) return;
            const id = button.form.elements.template.value;
            if (id && await dialogV2().confirm({ content: t("Templates.ConfirmDelete"), rejectClose: false })) await game.settings.set(MODULE_ID, "shieldTemplates", shieldTemplates().filter(entry => entry.id !== id));
          } }
        ] });
    }
  }
  game.settings.registerMenu(MODULE_ID, "templateManager", { name: t("Templates.Title"), label: t("Templates.Title"), hint: t("Templates.Hint"), icon: "fa-solid fa-shield-halved", type: ShieldTemplateMenu, restricted: true });
}
async function playShieldSound(before, after) {
  if (after.hp >= before.hp) return;
  const outcome = !before.destroyed && after.destroyed ? "destroy" : !before.broken && after.broken ? "break" : null;
  const sounds = ["damage", outcome].filter(kind => kind && shieldSoundSettings(kind));
  if (sounds.length === 2 && game.socket) {
    // Каждый клиент ждёт конца своего звука, даже если файл загрузился с задержкой.
    game.socket.emit(`module.${MODULE_ID}`, { shieldSound: outcome, sender: game.user.id });
    void playShieldSounds(sounds, false);
  } else await playShieldSounds(sounds, true);
}

function shieldSoundSettings(kind) {
  const src = setting(`${kind}Sound`);
  if (!setting(`${kind}SoundEnabled`) || !src) return;
  const volume = clamp(number(setting(`${kind}SoundVolume`), 0.5), 0, 1);
  return { src, volume, autoplay: true, loop: false };
}

async function playShieldSounds(kinds, broadcast) {
  const sounds = kinds.map(kind => shieldSoundSettings(kind)).filter(Boolean);
  for (const [index, data] of sounds.entries()) {
    try {
      const sound = await foundry.audio.AudioHelper.play(data, broadcast);
      if (index < sounds.length - 1 && sound?.playing) {
        await new Promise(resolve => {
          const finish = () => {
            sound.removeEventListener("end", finish);
            sound.removeEventListener("stop", finish);
            resolve();
          };
          sound.addEventListener("end", finish);
          sound.addEventListener("stop", finish);
        });
      }
    }
    catch (error) { debug("Ошибка воспроизведения звука щита", { src: data.src, error }); }
  }
}

function blacklistItemLabel(item) {
  const name = String(item.name ?? "");
  const original = item.flags?.babele?.originalName;
  return original && !/\[[^\]]+\]/.test(name) ? `${name} [${original}]` : name;
}

function blacklistEntry(value, display = {}) {
  const kind = display.kind ?? (/^(?:Compendium|Actor|Item|Scene)\./.test(value) ? "uuid"
    : /^[a-zA-Z0-9]{16}$/.test(value) ? "id" : "name");
  return { value, kind, name: kind === "name" ? (/\[[^\]]+\]/.test(value) ? value : `[${value}]`) : display.name || value,
    img: kind === "name" ? "" : display.img || "" };
}

async function resolveBlacklistEntry(entry) {
  // Названия никогда не ищем среди документов: это правило сопоставления, а не ссылка.
  if (entry.kind === "name" || entry.name !== entry.value) return entry;
  try {
    const item = entry.kind === "uuid" ? await globalThis.fromUuid?.(entry.value)
      : game.items?.get(entry.value);
    if (item?.documentName === "Item") Object.assign(entry, { name: blacklistItemLabel(item), img: item.img || "" });
  } catch (error) { debug("Предмет из блэклиста недоступен", error); }
  return entry;
}

function blacklistRows(entries, query = "") {
  const needle = normalizedName(query);
  const visible = entries.filter(entry => normalizedName(`${entry.name} ${entry.value}`).includes(needle));
  const rows = visible.map(entry => `<tr><td><div class="blacklist-item">
    ${entry.img ? `<img src="${esc(entry.img)}" alt="" loading="lazy">` : `<i class="fa-solid ${entry.kind === "name" ? "fa-font" : "fa-link"}" aria-hidden="true"></i>`}
    <div><span class="blacklist-name">${esc(entry.name)}</span>${entry.kind !== "name" ? `<details><summary>${t("Blacklist.Reference")}</summary><code>${esc(entry.value)}</code></details>` : ""}</div>
    </div></td><td><span class="blacklist-method">${t(`Blacklist.${entry.kind === "name" ? "ByName" : entry.kind === "uuid" ? "ByUUID" : "ByID"}`)}</span></td>
    <td><button type="button" class="blacklist-remove" data-blacklist-remove="${esc(entry.value)}" aria-label="${esc(t("Blacklist.Remove", { name: entry.name }))}" title="${t("Blacklist.Delete")}"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></td></tr>`).join("");
  return { count: visible.length, html: rows || `<tr><td colspan="3" class="blacklist-empty">${t(entries.length ? "Blacklist.NoResults" : "Blacklist.Empty")}</td></tr>` };
}

async function dropBlacklistItem(event, add) {
  event.preventDefault();
  if (!game.user.isGM) return;
  try {
    const data = JSON.parse(event.dataTransfer.getData("text/plain"));
    if (data.type !== "Item") return;
    const item = await CONFIG.Item.documentClass.fromDropData(data);
    if (!item) return;
    const reference = item._stats?.compendiumSource || item.uuid;
    if (reference) add(blacklistEntry(reference, { kind: "uuid", name: blacklistItemLabel(item), img: item.img || "" }));
  } catch (error) { debug("Не удалось добавить предмет в блэклист", error); ui.notifications.warn(t("Blacklist.DropFailed")); }
}

function registerBlacklistMenu() {
  if (!game.settings.registerMenu) return;
  class ShieldBlacklistMenu extends foundry.applications.api.DialogV2 {
    // Общие операции редактора используются и встроенным меню настроек.
    static createEntry = blacklistEntry;
    static resolveEntry = resolveBlacklistEntry;
    static rows = blacklistRows;
    static drop = dropBlacklistItem;
    draft;
    pending = new Set();
    constructor(options = {}) {
      let save;
      super({ ...options, window: { title: t("Blacklist.Title") }, position: { width: 520 },
        classes: ["dialog", `${MODULE_ID}-blacklist-dialog`],
        content: `<section class="${MODULE_ID}-blacklist">
          <div class="blacklist-toolbar"><input type="search" name="blacklistSearch" placeholder="${t("Blacklist.Search")}" aria-label="${t("Blacklist.Search")}"><span data-blacklist-count role="status"></span></div>
          <div class="blacklist-add"><select name="blacklistKind" aria-label="${t("Blacklist.Method")}"><option value="name">${t("Blacklist.ByName")}</option><option value="id">${t("Blacklist.ByReference")}</option></select>
          <input name="blacklistValue" placeholder="${t("Blacklist.AddPlaceholder")}" aria-label="${t("Blacklist.AddPlaceholder")}"><button type="button" data-blacklist-add title="${t("Blacklist.Add")}" aria-label="${t("Blacklist.Add")}"><i class="fa-solid fa-plus" aria-hidden="true"></i></button></div>
          <div class="blacklist-drop"><i class="fa-solid fa-arrow-down" aria-hidden="true"></i> ${t("Blacklist.DropHere")}</div>
          <div class="blacklist-table-scroll"><table><thead><tr><th scope="col">${t("Blacklist.Name")}</th><th scope="col">${t("Blacklist.Method")}</th><th scope="col"><span class="sr-only">${t("Blacklist.Delete")}</span></th></tr></thead><tbody data-blacklist-rows></tbody></table></div>
          <details class="blacklist-help"><summary>ⓘ ${t("Blacklist.Help")}</summary><p>${t("Blacklist.Hint")}</p></details>
        </section>`,
        buttons: [{ action: "save", label: t("Common.Save"), callback: () => save() }, { action: "cancel", label: t("Common.Cancel") }] });
      const display = setting("blacklistDisplay") ?? {};
      this.draft = (setting("blacklist") ?? []).map(value => blacklistEntry(value, display[value]));
      save = () => this.saveDraft();
      this.addEventListener("render", () => {
        const root = this.element.querySelector(`.${MODULE_ID}-blacklist`);
        this.refreshRows();
        if (root.dataset.bound) return;
        root.dataset.bound = "true";
        root.querySelector('[name="blacklistSearch"]').addEventListener("input", () => this.refreshRows());
        root.querySelector('[name="blacklistSearch"]').addEventListener("keydown", event => {
          if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); }
        });
        root.querySelector('[data-blacklist-add]').addEventListener("click", () => this.addTypedEntry());
        root.querySelector('[name="blacklistValue"]').addEventListener("keydown", event => {
          if (event.key === "Enter") { event.preventDefault(); event.stopPropagation(); this.addTypedEntry(); }
        });
        root.addEventListener("click", event => {
          const button = event.target.closest("[data-blacklist-remove]");
          if (!button) return;
          this.draft = this.draft.filter(entry => entry.value !== button.dataset.blacklistRemove);
          this.refreshRows();
        });
        const zone = root.querySelector(".blacklist-drop");
        root.addEventListener("dragover", event => { event.preventDefault(); zone.classList.add("drag-over"); });
        root.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
        root.addEventListener("drop", event => {
          zone.classList.remove("drag-over");
          this.track(dropBlacklistItem(event, entry => this.addEntry(entry)));
        });
        this.track(Promise.all(this.draft.map(entry => resolveBlacklistEntry(entry))).then(() => this.refreshRows()));
      });
    }
    track(promise) {
      this.pending.add(promise);
      void promise.finally(() => this.pending.delete(promise));
    }
    addEntry(entry) {
      const duplicate = this.draft.find(existing => existing.value === entry.value || (existing.kind === "name" && entry.kind === "name" && normalizedName(existing.value) === normalizedName(entry.value)));
      if (duplicate) { if (entry.kind !== "name") Object.assign(duplicate, entry); }
      else this.draft.push(entry);
      this.refreshRows();
    }
    addTypedEntry() {
      const input = this.element.querySelector('[name="blacklistValue"]');
      const value = input.value.trim();
      if (!value) return;
      const selected = this.element.querySelector('[name="blacklistKind"]').value;
      const entry = blacklistEntry(value, { kind: selected === "name" ? "name" : value.includes(".") ? "uuid" : "id" });
      this.addEntry(entry); input.value = "";
      this.track(resolveBlacklistEntry(entry).then(() => this.refreshRows()));
    }
    refreshRows() {
      const root = this.element?.querySelector?.(`.${MODULE_ID}-blacklist`);
      if (!root) return;
      const view = blacklistRows(this.draft, root.querySelector('[name="blacklistSearch"]').value);
      root.querySelector('[data-blacklist-rows]').innerHTML = view.html;
      root.querySelector('[data-blacklist-count]').textContent = t("Blacklist.Count", { shown: view.count, total: this.draft.length });
    }
    async saveDraft() {
      if (!game.user.isGM) return;
      await Promise.all(this.pending);
      if (!game.user.isGM) return;
      // Правила остаются массивом строк; подписи и картинки хранятся отдельно и не меняют блокировку.
      await game.settings.set(MODULE_ID, "blacklistDisplay", Object.fromEntries(this.draft.map(({ value, ...display }) => [value, display])));
      await game.settings.set(MODULE_ID, "blacklist", this.draft.map(entry => entry.value));
    }
  }
  game.settings.registerMenu(MODULE_ID, "blacklistManager", { name: t("Blacklist.Title"), label: t("Blacklist.Title"),
    hint: t("Blacklist.Hint"), icon: "fa-solid fa-ban", type: ShieldBlacklistMenu, restricted: true });
}

Hooks.on("preUpdateItem", protectShieldConfiguration);
