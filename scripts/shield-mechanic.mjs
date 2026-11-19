/**
 * PF2e Shield action Mechanic from DnD
 * Foundry VTT 14.370 / dnd5e 6.0.6
 *
 * Надетый исправный щит позволяет блокировать урон без отдельного поднятия щита.
 */

const MODULE_ID = "pf2e-shield-action-mechanic-from-dnd";
const SYSTEM_ID = "dnd5e";
const CONFIG_FLAG = "config";
const STATE_FLAG = "state";
const REACTION_FLAG = "reaction";
const COVER_FLAG = "towerCover";
const BLOCK_RULES = Object.freeze({ blockRanged: true, blockSpellAttacks: true, meleeOnly: false });
const BASH_DEFAULTS = Object.freeze({ bashAttackBonus: 0, bashDamage: "1d4 + @abilities.str.mod", bashDamageType: "bludgeoning", bashProficient: true });

function bashValues(source = {}) {
  return { bashAttackBonus: number(source.bashAttackBonus, 0), bashDamage: String(source.bashDamage || BASH_DEFAULTS.bashDamage),
    bashDamageType: String(source.bashDamageType || BASH_DEFAULTS.bashDamageType), bashProficient: source.bashProficient !== false };
}

function bashFields(source) {
  const data = bashValues(source);
  return `<fieldset><legend>${t("Config.Bash")}</legend>
    <label>${t("Config.BashBonus")} <input name="bashAttackBonus" type="number" step="1" value="${data.bashAttackBonus}"></label>
    <label>${t("Config.BashDamage")} <input name="bashDamage" value="${esc(data.bashDamage)}"></label>
    <label>${t("Config.BashType")} <input name="bashDamageType" value="${esc(data.bashDamageType)}"></label>
    <label class="checkbox"><input name="bashProficient" type="checkbox" ${data.bashProficient ? "checked" : ""}> ${t("Config.BashProficient")}</label></fieldset>`;
}

function readBashFields(form) {
  return bashValues(Object.fromEntries(Object.keys(BASH_DEFAULTS).map(key => [key,
    key === "bashProficient" ? (form.elements[key]?.checked ?? true) : form.elements[key]?.value])));
}

function damageSource(context = {}) {
  const message = context.originatingMessage ?? (context.midi?.itemCardUuid
    ? globalThis.fromUuidSync?.(context.midi.itemCardUuid, { strict: false }) : null);
  const activity = context.activity ?? context.workflow?.activity ?? message?.getAssociatedActivity?.();
  const item = activity?.item ?? context.item ?? context.workflow?.item ?? message?.getAssociatedItem?.();
  const saved = midiMetadata(context)?.source ?? midiMetadata(context.damageItem?.calcDamageOptions ?? context.ditem?.calcDamageOptions)?.source;
  if (!item && !activity && saved) return saved;
  const ids = [item?.id, item?.uuid, item?._stats?.compendiumSource, item?.flags?.core?.sourceId].filter(Boolean);
  return { name: item?.name || activity?.name || saved?.name || t("Block.UnknownAttack"),
    names: [item?.name, activity?.name, item?.flags?.babele?.originalName].filter(Boolean), ids };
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
  return `<fieldset><legend>${t("Config.BlockRules")}</legend><p class="hint">${t("Config.BlockRulesHint")}</p>${Object.keys(BLOCK_RULES).map(key =>
    `<label class="checkbox"><input type="checkbox" name="${key}" ${rules[key] ? "checked" : ""} ${key === "blockSpellAttacks" && source.spellBlockLocked ? "disabled" : ""}> ${t(`Config.${key}`)}</label>`).join("")}
    ${setting("requireMagicalShield") ? `<p class="hint">${t(source.spellBlockLocked ? "Config.MagicRequired" : "Config.MagicRuleHint")}</p>` : ""}</fieldset>`;
}

function readBlockRules(form) {
  return Object.fromEntries(Object.keys(BLOCK_RULES).map(key => [key, Boolean(form.elements[key]?.checked)]));
}

function incomingAttackKind(context = {}) {
  const saved = midiMetadata(context)?.attackKind;
  const workflow = context.workflow;
  const message = context.originatingMessage ?? (context.midi?.itemCardUuid
    ? globalThis.fromUuidSync?.(context.midi.itemCardUuid, { strict: false }) : null);
  const activity = context.activity ?? workflow?.activity ?? message?.getAssociatedActivity?.();
  const item = activity?.item ?? context.item ?? workflow?.item ?? message?.getAssociatedItem?.();
  // Спасбросок и автоматический урон не имеют типа msak/rsak. Проверяем источник,
  // включая itemType из отложенной карточки Midi и старые метаданные «other».
  const isSpell = item?.type === "spell" || context.midi?.itemType === "spell"
    || context.damageItem?.calcDamageOptions?.midi?.itemType === "spell"
    || context.ditem?.calcDamageOptions?.midi?.itemType === "spell";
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
  tower: { hardness: 5, maxHP: 20, brokenThreshold: 10, acBonus: 2 }
});

let originalApplyDamage;
const midiDamageDecisions = new WeakMap();
const pendingDamageUpdates = new WeakMap();
const actorDamageQueues = new Map();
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
        acBonus: 2
      }
    : presetValues(preset) ?? PRESETS.steel;
  const maxHP = Math.max(1, Math.floor(number(storedConfig.maxHP, fallback.maxHP)));
  const brokenThreshold = clamp(Math.floor(number(storedConfig.brokenThreshold, fallback.brokenThreshold)), 0, maxHP);
  const state = shield?.getFlag(MODULE_ID, STATE_FLAG) ?? {};
  const hp = clamp(number(state.hp, maxHP), 0, maxHP);
  return {
    preset,
    ...shieldBlockRules(shield, { ...fallback, ...storedConfig }),
    spellBlockLocked: spellBlockLocked(shield),
    enabled: storedConfig.enabled !== false,
    hardness: Math.max(0, number(storedConfig.hardness, fallback.hardness)),
    maxHP,
    brokenThreshold,
    acBonus: Math.max(0, number(storedConfig.acBonus, fallback.acBonus)),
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

function canBlock(actor, shield, data = getShieldData(shield)) {
  if (!actor || !isEquippedShield(shield) || !data.enabled || data.destroyed) return false;
  if (data.broken && !setting("allowBrokenBlock")) return false;
  return canUseReaction(actor);
}

function getCombatTurnSerial(combat = game.combat) {
  if (!combat?.started || !Number.isFinite(combat.turn) || !combat.turns?.length) return null;
  return (Math.max(0, combat.round ?? 0) * combat.turns.length) + combat.turn;
}

function getNextActorTurnSerial(actor, combat = game.combat) {
  const now = getCombatTurnSerial(combat);
  if (now === null) return null;
  const index = combat.turns.findIndex(combatant => combatant.actor?.id === actor.id);
  if (index < 0) return null;
  const length = combat.turns.length;
  let next = (Math.max(0, combat.round ?? 0) * length) + index;
  if (next <= now) next += length;
  return next;
}

function canUseReaction(actor) {
  const mode = setting("blockLimit");
  if (mode === "unlimited" || !game.combat?.started) return true;
  if (setting("syncMidiReaction") && midiAPI()?.hasUsedReaction?.(actor)) return false;
  const last = actor.getFlag(MODULE_ID, REACTION_FLAG);
  if (!last || last.combatId !== game.combat.id) return true;
  if (mode === "round") return last.round !== game.combat.round;
  const now = getCombatTurnSerial();
  return now === null || last.availableAt === null || now >= last.availableAt;
}

async function markReactionUsed(actor) {
  const mode = setting("blockLimit");
  if (mode === "unlimited" || !game.combat?.started) return;
  await actor.setFlag(MODULE_ID, REACTION_FLAG, {
    combatId: game.combat.id,
    round: game.combat.round,
    availableAt: mode === "turn" ? getNextActorTurnSerial(actor) : null
  });
  if (setting("syncMidiReaction")) await midiAPI()?.setReactionUsed?.(actor);
}

function getPromptRecipient(actor) {
  const mode = setting("promptRecipient");
  if (mode === "applying") return game.user;
  if (mode === "gm") return game.users.activeGM ?? game.user;
  const ownerLevel = CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
  const owners = game.users.filter(user => user.active && actor.testUserPermission(user, ownerLevel));
  return owners.find(user => !user.isGM) ?? owners.find(user => user.id === game.user.id) ?? game.users.activeGM ?? game.user;
}

function dialogV2() {
  return foundry.applications.api.DialogV2;
}

async function askForBlock(actor, shield, damage, data, source = {}) {
  const target = getPromptRecipient(actor);
  const revealDamage = target?.isGM || setting("showIncomingDamage");
  const seconds = Math.max(1, number(setting("blockTimeout"), 15));
  const deadline = Date.now() + seconds * 1000;
  const config = {
    window: { title: t("Block.Title") },
    position: { width: 420 },
    classes: ["dialog", `${MODULE_ID}-block-dialog`],
    content: `<section class="${MODULE_ID}-prompt" data-shield-deadline="${deadline}">
      <p class="block-bearer">${esc(actor.name)}</p>
      <p class="block-incoming">${revealDamage ? t("Block.IncomingDamage", { damage }) : t("Block.HiddenDamage")}</p>
      <div class="block-shield">
        <p class="block-question">${t("Block.Prompt", { shield: esc(shield.name), attack: esc(source.name || t("Block.UnknownAttack")) })}</p>
        <div class="block-stats">
          <div><span>${t("Sheet.Hardness")}</span><strong>${data.hardness}</strong></div>
          <div><span>${t("Block.ShieldHP")}</span><strong>${data.hp} / ${data.maxHP}</strong></div>
        </div>
      </div>
      ${revealDamage ? `<p class="hint">${t("Block.Remaining", { remaining: Math.max(0, damage - data.hardness) })}</p>` : ""}
      <p class="block-timer" role="timer">${t("Block.Timer")} <strong data-shield-seconds>${seconds}</strong> ${t("Block.Seconds")}</p>
    </section>`,
    buttons: [
      { action: "block", label: t("Block.Use"), icon: "fa-solid fa-shield-halved", default: true },
      { action: "pass", label: t("Block.Pass"), icon: "fa-solid fa-arrow-right" }
    ],
    rejectClose: false
  };
  const DialogV2 = dialogV2();
  let timeout;
  try {
    // Удалённый запрос содержит только сериализуемые данные, без callback-функций.
    const request = target?.id === game.user.id ? DialogV2.wait(config) : DialogV2.query(target, "wait", config);
    const response = await Promise.race([request, new Promise(resolve => { timeout = setTimeout(() => resolve("pass"), seconds * 1000); })]);
    return response === "block" && Date.now() < deadline;
  } catch (error) {
    debug("Не удалось запросить блок; урон применяется без блока", error);
    ui.notifications.warn(t("Notify.PromptFailed"));
    return false;
  } finally { clearTimeout(timeout); }
}

const promptTimers = new WeakMap();
function startBlockTimer(app) {
  const root = app.element?.querySelector?.(`.${MODULE_ID}-prompt[data-shield-deadline]`);
  if (!root || promptTimers.has(app)) return;
  const deadline = Number(root.dataset.shieldDeadline);
  if (!Number.isFinite(deadline)) return;
  const tick = () => {
    const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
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
  const planned = midiMetadata(options)?.midiBlock;
  if (planned && amount >= 0) pendingDamageUpdates.set(updates, { actorUuid: actor.uuid, midiBlock: planned });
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

async function updateShieldState(shield, state) {
  return shield.setFlag(MODULE_ID, STATE_FLAG, state);
}

async function postBlock(actor, shield, block) {
  const data = getShieldData(shield);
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
  await markReactionUsed(actor);

  if ((state.broken || state.destroyed) && setting("autoUnequipBroken") && shield.system.equipped) {
    await shield.update({ "system.equipped": false });
  }
  if ((state.broken || state.destroyed) && getTowerCoverEffect(actor, shield)) {
    await getTowerCoverEffect(actor, shield).delete();
  }
  if (setting("createChatCards")) await createBlockCard(actor, shield, data, state, block);
  if (state.destroyed) ui.notifications.warn(t("Notify.Destroyed", { shield: shield.name }));
  else if (state.broken) ui.notifications.warn(t("Notify.Broken", { shield: shield.name }));
}

async function createBlockCard(actor, shield, before, after, block) {
  const hpPercent = clamp(after.hp / before.maxHP * 100, 0, 100);
  const thresholdPercent = clamp(before.brokenThreshold / before.maxHP * 100, 0, 100);
  const condition = after.destroyed ? "destroyed" : after.broken ? "broken" : "ready";
  const conditionLabel = after.destroyed ? t("State.Destroyed") : after.broken ? t("State.Broken") : t("Sheet.Ready");
  const content = `<section class="${MODULE_ID}-card">
    <header><img src="${esc(shield.img)}" alt=""><strong>${t("Block.CardTitle")}</strong></header>
    <table class="shield-results" aria-label="${t("Block.CardTitle")}"><tbody>
      <tr><th scope="row">${t("Block.Damage")}</th><td>${number(block.amount)}</td></tr>
      <tr><th scope="row">${t("Block.Hardness")}</th><td>${number(block.applied)}</td></tr>
      <tr><th scope="row">${t("Block.ToActor")}</th><td><strong>${number(block.remaining)}</strong></td></tr>
      <tr><th scope="row">${t("Block.ToShield")}</th><td><strong>${number(block.remaining)}</strong></td></tr>
      <tr><th scope="row">${t("Block.ShieldHP")}</th><td>${after.hp} / ${before.maxHP}</td></tr>
    </tbody></table>
    <div class="shield-durability ${condition}">
      <div class="durability-label"><strong>${t("Block.ShieldHP")}: ${after.hp} / ${before.maxHP}</strong><span>${conditionLabel}</span></div>
      <div class="durability-track" role="meter" aria-label="${t("Block.ShieldHP")}" aria-valuemin="0" aria-valuemax="${before.maxHP}" aria-valuenow="${after.hp}">
        <span class="durability-fill" style="width: ${hpPercent}%"></span>
        <span class="durability-threshold" style="left: ${thresholdPercent}%" title="${t("Sheet.BrokenThreshold")}: ${before.brokenThreshold}"></span>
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
  if (!canBlock(actor, shield, data) || isBlacklisted(options) || !allowsAttack(data, incomingAttackKind(options))) return apply(damages, options);
  if (!shield.isOwner && !game.user.isGM) return apply(damages, options);

  const damage = previewDamage(actor, damages, options);
  if (damage <= 0) return apply(damages, options);

  const promptMode = setting("promptMode");
  if (promptMode === "manual") return apply(damages, options);
  const selected = promptMode === "automatic" || await askForBlock(actor, shield, damage, data, damageSource(options));
  if (!selected || !canBlock(actor, shield) || isBlacklisted(options) || !allowsAttack(getShieldData(shield), incomingAttackKind(options))) return apply(damages, options);

  const block = {
    actorUuid: actor.uuid,
    shieldUuid: shield.uuid,
    amount: damage,
    hardness: data.hardness,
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
  const details = damageItem.damageDetail;
  if (!Array.isArray(details)) return 0;
  const total = details.reduce((sum, part) => ["temphp", "midi-none", "vitality", "maximum"].includes(part.type)
    ? sum : sum + number(part.value), 0);
  return Math.max(0, Math.floor(total));
}

async function onMidiPreTargetDamage(target, context) {
  const damageItem = context?.damageItem ?? context?.ditem;
  const actor = target?.actor ?? target?.document?.actor;
  if (!damageItem || !actor || !setting("enabled") || !setting("midiIntegration") || !isDnd5e()) return;
  if (midiDamageDecisions.has(damageItem)) return midiDamageDecisions.get(damageItem);
  const decision = (async () => {
    damageItem.calcDamageOptions ??= {};
    damageItem.calcDamageOptions.midi ??= {};
    const metadata = damageItem.calcDamageOptions.midi[MODULE_ID] ??= {};
    metadata.attackKind = incomingAttackKind(context);
    metadata.source = damageSource(context);
    const shield = getEquippedShield(actor);
    const damage = midiIncomingDamage(damageItem);
    const mode = setting("promptMode");
    if (!shield || damage <= 0 || mode === "manual" || damageItem.wasHit === false || !canBlock(actor, shield)) return;
    const api = midiAPI();
    if (!api?.modifyDamageBy) { debug("Midi-QOL.modifyDamageBy недоступен"); return; }
    const data = getShieldData(shield);
    if (isBlacklisted(context) || !allowsAttack(data, metadata.attackKind)) { metadata.midiHandled = true; return; }
    const selected = mode === "automatic" || await askForBlock(actor, shield, damage, data, metadata.source);
    // Midi сохраняет в карточке только разрешённые scopes options, включая midi.
    metadata.midiHandled = true;
    if (!selected || !canBlock(actor, shield) || isBlacklisted(context) || !allowsAttack(getShieldData(shield), metadata.attackKind)) return;
    const applied = Math.min(damage, data.hardness);
    const block = {
      id: foundry.utils.randomID(), actorUuid: actor.uuid, shieldUuid: shield.uuid,
      amount: damage, hardness: data.hardness, applied, remaining: damage - applied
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
    ensureBlockUpdate(updates, planned);
    const result = await wrapped(updates, options);
    if (result) await commitMidiBlock(actor, planned);
    return result;
  }
  if (!pending || pending.actorUuid !== actor.uuid || !setting("enabled") || !setting("midiIntegration")) return wrapped(updates, options);
  return queueActorDamage(actor, async () => {
    const shield = getEquippedShield(actor);
    if (!shield || !canBlock(actor, shield) || (!shield.isOwner && !game.user.isGM) || setting("promptMode") === "manual") return wrapped(updates, options);
    const data = getShieldData(shield);
    if (isBlacklisted(options) || !allowsAttack(data, incomingAttackKind(options))) return wrapped(updates, options);
    const selected = setting("promptMode") === "automatic" || await askForBlock(actor, shield, pending.amount, data, damageSource(options));
    if (!selected || !canBlock(actor, shield) || isBlacklisted(options) || !allowsAttack(getShieldData(shield), incomingAttackKind(options))) return wrapped(updates, options);
    const block = { amount: pending.amount, applied: Math.min(data.hardness, pending.amount) };
    block.remaining = block.amount - block.applied;
    rewriteHitPointUpdates(actor, block.amount, updates, block.applied);
    if (options.midi) options.midi.amount = block.remaining;
    ensureBlockUpdate(updates, block);
    const result = await wrapped(updates, options);
    if (result) await postBlock(actor, shield, block);
    return result;
  });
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
  await updateShieldState(shield, state);
  if (!state.broken && !state.destroyed && setting("reequipAfterRepair") && !shield.system.equipped) {
    await shield.update({ "system.equipped": true });
  }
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
  const DialogV2 = dialogV2();
  const result = await DialogV2.wait({
    window: { title: t("Block.ManualTitle") },
    content: `<p>${t("Block.ManualPrompt", { shield: esc(shield.name), hardness: data.hardness })}</p>
      <fieldset><label>${t("Block.Damage")} <input type="number" name="damage" min="0" step="1" value="0" autofocus></label>
      <label>${t("Block.Source")} <input name="source" type="text" ${(setting("blacklist") ?? []).length ? "required" : ""}></label>
      <label>${t("Block.AttackKind")} <select name="attackKind">${["unknown", "mwak", "rwak", "msak", "rsak", "spell", "other"].map(key => `<option value="${key}">${t(`AttackKind.${key}`)}</option>`).join("")}</select></label></fieldset>`,
    buttons: [
      { action: "block", label: t("Block.Use"), icon: "fa-solid fa-shield-halved", default: true,
        callback: (_event, button) => ({ damage: number(button.form.elements.damage.value), kind: button.form.elements.attackKind.value, source: button.form.elements.source.value.trim() }) },
      { action: "cancel", label: t("Common.Cancel") }
    ],
    close: () => null
  });
  if (!result || result === "cancel" || result.damage <= 0) return;
  if ((setting("blacklist") ?? []).length && (!result.source || isBlacklisted({ item: { name: result.source, id: result.source, uuid: result.source } }))) {
    return ui.notifications.warn(t("Blacklist.ManualRejected"));
  }
  if (!allowsAttack(getShieldData(shield), result.kind)) return ui.notifications.warn(t("Notify.AttackNotAllowed"));
  const damage = result.damage;
  const applied = Math.min(data.hardness, damage);
  const block = { actorUuid: actor.uuid, shieldUuid: shield.uuid, amount: damage, hardness: data.hardness, applied,
    remaining: damage - applied };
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

function getTowerCoverEffect(actor, shield) {
  return actor.effects.find(effect => effect.getFlag(MODULE_ID, COVER_FLAG)?.shieldUuid === shield.uuid);
}

async function takeCoverWithTowerShield(actor, shield = getEquippedShield(actor)) {
  if (!setting("towerCoverEnabled")) return;
  if (!isEquippedShield(shield)) return ui.notifications.warn(t("Notify.NoEquippedShield"));
  const data = getShieldData(shield);
  if (data.preset !== "tower") return ui.notifications.warn(t("Notify.NotTowerShield"));
  const existing = getTowerCoverEffect(actor, shield);
  if (existing) {
    await existing.delete();
    return;
  }
  const bonus = setting("towerCoverBonus");
  // Срок окончания контролирует наш updateCombat; формат длительности соответствует v14.
  const duration = game.combat?.started ? { value: 1, units: "rounds", expiry: null } : {};
  await actor.createEmbeddedDocuments("ActiveEffect", [{
    name: t("Cover.EffectName", { shield: shield.name }),
    img: shield.img,
    origin: shield.uuid,
    disabled: false,
    duration,
    type: "base",
    system: { changes: [{
      key: "system.attributes.ac.bonus",
      mode: CONST.ACTIVE_EFFECT_MODES.ADD,
      value: String(bonus),
      priority: 20
    }] },
    flags: { [MODULE_ID]: { [COVER_FLAG]: { shieldUuid: shield.uuid } } }
  }]);
  ui.notifications.info(t("Notify.Cover", { bonus }));
}

async function clearTowerCoverAtTurnStart(combat, changes) {
  if (!setting("towerCoverEnabled") || !("turn" in changes || "round" in changes)) return;
  const actor = combat.combatant?.actor;
  if (!actor || (!actor.isOwner && !game.user.isGM)) return;
  const effects = actor.effects.filter(effect => effect.getFlag(MODULE_ID, COVER_FLAG));
  if (effects.length) await actor.deleteEmbeddedDocuments("ActiveEffect", effects.map(effect => effect.id));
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
      select?.addEventListener("change", () => {
        const preset = presetValues(select.value);
        select.form.dataset.shieldTemplateApplied = "true";
        if (!preset) return;
        for (const key of ["hardness", "maxHP", "brokenThreshold", "acBonus"]) select.form.elements[key].value = preset[key];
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
      <fieldset><legend>${t("Config.PF2eStats")}</legend>
        <label>${t("Config.Preset")} <select name="preset">
          ${["auto", "buckler", "wood", "steel", "tower", "custom", ...shieldTemplates().map(entry => `template:${entry.id}`), ...(data.preset.startsWith("template:") && !presetValues(data.preset) ? [data.preset] : [])].map(key => `<option value="${esc(key)}" ${data.preset === key ? "selected" : ""}>${esc(presetLabel(shield, key))}</option>`).join("")}
        </select></label>
        <label>${t("Config.Hardness")} <input type="number" name="hardness" min="0" step="1" value="${data.hardness}"></label>
        <label>${t("Config.MaxHP")} <input type="number" name="maxHP" min="1" step="1" value="${data.maxHP}"></label>
        <label>${t("Config.BrokenThreshold")} <input type="number" name="brokenThreshold" min="0" step="1" value="${data.brokenThreshold}"></label>
        <label>${t("Config.ACBonus")} <input type="number" name="acBonus" min="0" step="1" value="${data.acBonus}"></label>
        <label class="checkbox"><input type="checkbox" name="enabled" ${data.enabled ? "checked" : ""}> ${t("Config.Enabled")}</label>
      </fieldset>
      ${blockRuleFields(data)}
      <fieldset><legend>${t("Config.Bash")}</legend>
        <label>${t("Config.BashBonus")} <input type="number" name="bashAttackBonus" step="1" value="${data.bashAttackBonus}"></label>
        <label>${t("Config.BashDamage")} <input type="text" name="bashDamage" value="${esc(data.bashDamage)}"></label>
        <label>${t("Config.BashType")} <input type="text" name="bashDamageType" value="${esc(data.bashDamageType)}"></label>
        <label class="checkbox"><input type="checkbox" name="bashProficient" ${data.bashProficient ? "checked" : ""}> ${t("Config.BashProficient")}</label>
      </fieldset>
      <label class="checkbox"><input type="checkbox" name="syncAC" ${setting("acIntegration") === "sync" ? "checked" : ""}> ${t("Config.SyncAC")}</label>
    </section>`,
    buttons: [
      { action: "save", label: t("Common.Save"), icon: "fa-solid fa-floppy-disk", default: true,
        callback: (_event, button) => readShieldConfigForm(button.form) },
      { action: "cancel", label: t("Common.Cancel") }
    ],
    close: () => null
  });
  if (!result || result === "cancel" || !canConfigureShield(shield)) return;
  const changedPreset = result.preset !== data.preset && result.preset !== "custom" && result.preset !== "auto";
  const selectedPreset = changedPreset && !result.templateApplied ? presetValues(result.preset) : null;
  const config = {
    preset: result.preset,
    templateName: result.preset.startsWith("template:") ? presetLabel(shield, result.preset) : "",
    enabled: result.enabled,
    ...shieldBlockRules(shield, selectedPreset ?? { ...data, ...result }),
    hardness: Math.max(0, selectedPreset?.hardness ?? result.hardness),
    maxHP: Math.max(1, selectedPreset?.maxHP ?? result.maxHP),
    brokenThreshold: Math.max(0, selectedPreset?.brokenThreshold ?? result.brokenThreshold),
    acBonus: Math.max(0, selectedPreset?.acBonus ?? result.acBonus),
    ...bashValues(selectedPreset ?? result)
  };
  if (spellBlockLocked(shield)) {
    // Не сохраняем вынужденный запрет как ручной выбор: при добавлении mgc нужен магический default.
    // Уже сохранённое предпочтение (либо выбранный шаблон) сохраняется, но не обходит ограничение.
    const previous = shield.getFlag(MODULE_ID, CONFIG_FLAG) ?? {};
    const preference = (changedPreset || result.templateApplied) ? presetValues(result.preset) ?? previous : previous;
    if (typeof preference.blockSpellAttacks === "boolean") config.blockSpellAttacks = preference.blockSpellAttacks;
    else delete config.blockSpellAttacks;
  }
  config.brokenThreshold = Math.min(config.brokenThreshold, config.maxHP);
  await shield.setFlag(MODULE_ID, CONFIG_FLAG, config);
  const currentState = shield.getFlag(MODULE_ID, STATE_FLAG);
  if (!currentState) await updateShieldState(shield, { hp: config.maxHP, broken: false, destroyed: false, updatedAt: Date.now() });
  else if (number(currentState.hp) > config.maxHP) await updateShieldState(shield, { ...currentState, hp: config.maxHP });
  if (result.syncAC) await shield.update({ "system.armor.value": config.acBonus });
  ui.notifications.info(t("Notify.Saved", { shield: shield.name }));
}

function readShieldConfigForm(form) {
  const el = form.elements;
  return {
    ...readBlockRules(form),
    templateApplied: form.dataset?.shieldTemplateApplied === "true",
    preset: el.preset.value,
    enabled: el.enabled.checked,
    hardness: number(el.hardness.value),
    maxHP: number(el.maxHP.value, 1),
    brokenThreshold: number(el.brokenThreshold.value),
    acBonus: number(el.acBonus.value),
    bashAttackBonus: number(el.bashAttackBonus.value),
    bashDamage: el.bashDamage.value,
    bashDamageType: el.bashDamageType.value,
    bashProficient: el.bashProficient.checked,
    syncAC: el.syncAC.checked
  };
}

async function openShieldMenu(actor, selectedShield) {
  const shield = selectedShield ?? getActorShield(actor);
  if (!shield) return ui.notifications.warn(t("Notify.NoShield"));
  const data = getShieldData(shield);
  const DialogV2 = dialogV2();
  const actions = actor ? ["block", "repair", "bash", "configure"] : ["repair", "configure"];
  if (!canConfigureShield(shield)) actions.splice(actions.indexOf("configure"), 1);
  if (actor && data.preset === "tower" && setting("towerCoverEnabled")) actions.splice(3, 0, "cover");
  const result = await DialogV2.wait({
    window: { title: t("Menu.Title", { shield: shield.name }) },
    content: `<section class="${MODULE_ID}-menu"><img src="${esc(shield.img)}" alt="">
      <div><p><strong>${esc(shield.name)}</strong></p><p>${t("Menu.Stats", data)}</p><p>${shield.system.equipped ? t("Menu.Equipped") : t("Menu.NotEquipped")}</p></div></section>`,
    buttons: actions.map(action => ({ action, label: t(`Menu.${action}`), icon: MENU_ICONS[action] })),
    close: () => null
  });
  if (result === "block") return manualShieldBlock(actor, shield);
  if (result === "repair") return openRepairDialog(shield);
  if (result === "bash") return rollShieldBash(actor, shield);
  if (result === "cover") return takeCoverWithTowerShield(actor, shield);
  if (result === "configure") return configureShield(shield);
}

const MENU_ICONS = Object.freeze({
  block: "fa-solid fa-shield-halved",
  repair: "fa-solid fa-hammer",
  bash: "fa-solid fa-hand-fist",
  cover: "fa-solid fa-person-shelter",
  configure: "fa-solid fa-gear"
});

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
    : !data.enabled ? t("Sheet.BlockDisabled")
      : data.destroyed ? t("State.Destroyed")
        : data.broken && !setting("allowBrokenBlock") ? t("State.Broken")
          : !actor ? t("Sheet.BlockNoActor")
            : !isEquippedShield(shield) ? t("Sheet.BlockUnequipped")
              : canBlock(actor, shield, data) ? t("Sheet.BlockReady") : t("Sheet.BlockUnavailable");
  const hpPercent = Math.round((data.hp / data.maxHP) * 100);
  const nativeAC = number(shield.system?.armor?.value);
  return `<header>
      <div><i class="fa-solid fa-shield-halved" aria-hidden="true"></i> <strong>${t("Sheet.Title")}</strong></div>
      <div class="status ${statusClass}">${esc(status)}</div>
    </header>
    <div class="summary">
      <span><b>${t("Sheet.Profile")}</b> ${esc(presetLabel(shield, data.preset))}</span>
      <span><b>${t("Sheet.Equipped")}</b> ${isEquippedShield(shield) ? t("Sheet.Yes") : t("Sheet.No")}</span>
      <span><b>${t("Sheet.Mechanics")}</b> <strong class="mechanics-state ${data.enabled && setting("enabled") ? "ready" : "destroyed"}">${data.enabled && setting("enabled") ? t("Sheet.Active") : t("Sheet.Inactive")}</strong></span>
    </div>
    <div class="metrics">
      <div class="metric hp"><span>${t("Sheet.HP")}</span><b>${data.hp} / ${data.maxHP}</b>
        <div class="hp-bar ${statusClass}" role="meter" aria-label="${t("Sheet.HP")}" aria-valuemin="0" aria-valuemax="${data.maxHP}" aria-valuenow="${data.hp}"><i style="width: ${hpPercent}%"></i></div>
      </div>
      <div class="metric"><span>${t("Sheet.Hardness")}</span><b>${data.hardness}</b></div>
      <div class="metric"><span>${t("Sheet.BrokenThreshold")}</span><b>${data.brokenThreshold}</b></div>
      <div class="metric"><span>${t("Sheet.PF2eAC")}</span><b>+${data.acBonus}</b></div>
      <div class="metric"><span>${t("Sheet.DndAC")}</span><b>+${nativeAC}</b></div>
      <div class="metric block"><span>${t("Sheet.Block")}</span><b>${esc(block)}</b></div>
    </div>
    <details><summary>${t("Config.BlockRules")}</summary>${Object.keys(BLOCK_RULES).map(key => `<p>${t(`Config.${key}`)}: <b>${data[key] ? t("Sheet.Yes") : t("Sheet.No")}</b></p>`).join("")}</details>
    <details open>
      <summary>${t("Sheet.Bash")}</summary>
      <div class="bash-details">
        <span>${t("Sheet.BashDamage")}: <b>${esc(data.bashDamage)}</b> (${esc(data.bashDamageType)})</span>
        <span>${t("Sheet.BashBonus")}: <b>${data.bashAttackBonus >= 0 ? "+" : ""}${data.bashAttackBonus}</b></span>
        <span>${t("Sheet.BashProficiency")}: <b>${data.bashProficient ? t("Sheet.Yes") : t("Sheet.No")}</b></span>
      </div>
    </details>
    <p class="reaction-rule">${t("Settings.blockLimit.Name")}: ${t(`Settings.blockLimit.${{ turn: "Turn", round: "Round", unlimited: "Unlimited" }[setting("blockLimit")]}`)}</p>
    ${data.preset === "tower" ? `<p>${t("Menu.cover")}: ${setting("towerCoverEnabled") ? `+${setting("towerCoverBonus")} ${t("Sheet.DndAC")}` : t("Sheet.Inactive")}</p>` : ""}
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
    html: '<section class="${MODULE_ID}-description-anchor"></section>',
    injectParams: { selector: '[data-tab-contents-for="description"]', position: "afterbegin" },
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
  const expanded = panel.querySelector("details")?.open ?? true;
  panel.innerHTML = getShieldStatusMarkup(shield);
  panel.querySelector("details").open = expanded;
  bindShieldStatusControls(panel, shield);

}

function refreshShieldSheets(document) {
  for (const panel of globalThis.document?.querySelectorAll("[data-shield-summary-uuid]") ?? []) {
    const item = globalThis.fromUuidSync?.(panel.dataset.shieldSummaryUuid);
    if (isShield(item)) panel.innerHTML = getShieldStatusMarkup(item, false);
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
  const register = (key, data) => game.settings.register(MODULE_ID, key, {
    name: t(`Settings.${key}.Name`), hint: t(`Settings.${key}.Hint`), scope: "world", config: true,
    onChange: () => refreshShieldSheets(), ...data
  });
  register("allowPlayerConfiguration", { type: Boolean, default: true });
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
  for (const kind of ["damage", "break"]) {
    register(kind + "SoundEnabled", { type: Boolean, default: false });
    register(kind + "Sound", { type: String, default: "", filePicker: "audio" });
    register(kind + "SoundVolume", { type: Number, default: 0.5, range: { min: 0, max: 1, step: 0.05 } });
  }
  registerTemplateMenu();
  registerBlacklistMenu();
  register("enabled", { type: Boolean, default: true });
  register("debugLogging", { type: Boolean, default: false, scope: "client" });
  register("midiIntegration", { type: Boolean, default: true });
  register("syncMidiReaction", { type: Boolean, default: true });
  register("promptMode", { type: String, default: "ask", choices: {
    ask: t("Settings.promptMode.Ask"), automatic: t("Settings.promptMode.Automatic"), manual: t("Settings.promptMode.Manual")
  }});
  register("promptRecipient", { type: String, default: "owner", choices: {
    owner: t("Settings.promptRecipient.Owner"), gm: t("Settings.promptRecipient.GM"), applying: t("Settings.promptRecipient.Applying")
  }});
  register("blockLimit", { type: String, default: "turn", choices: {
    turn: t("Settings.blockLimit.Turn"), round: t("Settings.blockLimit.Round"), unlimited: t("Settings.blockLimit.Unlimited")
  }});
  register("defaultPreset", { type: String, default: "auto", choices: defaultPresetChoices() });
  register("defaultHardness", { type: Number, default: 5, range: { min: 0, max: 100, step: 1 } });
  register("defaultHP", { type: Number, default: 20, range: { min: 1, max: 1000, step: 1 } });
  register("defaultBTPercent", { type: Number, default: 50, range: { min: 0, max: 100, step: 1 } });
  register("allowBrokenBlock", { type: Boolean, default: false });
  register("autoUnequipBroken", { type: Boolean, default: true });
  register("reequipAfterRepair", { type: Boolean, default: true });
  register("repairDestroyed", { type: Boolean, default: false });
  register("acIntegration", { type: String, default: "dnd", choices: {
    dnd: t("Settings.acIntegration.Dnd"), sync: t("Settings.acIntegration.Sync")
  }});
  register("towerCoverEnabled", { type: Boolean, default: true });
  register("towerCoverBonus", { type: Number, default: 2, range: { min: 0, max: 20, step: 1 } });
  register("createChatCards", { type: Boolean, default: true });
}

Hooks.once("init", () => {
  registerSettings();
});

Hooks.once("setup", installShieldSheetTab);

Hooks.once("ready", () => {
  if (!isDnd5e()) {
    ui.notifications.warn(t("Notify.WrongSystem"));
    return;
  }
  patchApplyDamage();
  installShieldSummary();
  installMidiIntegration();
  installTidyShieldTab(game.modules.get("tidy5e-sheet")?.api);
  debug("Подключённые модули", Object.fromEntries(["midi-qol", "dae", "tidy5e-sheet", "cat"].map(id => {
    const module = game.modules.get(id);
    return [id, { active: module?.active ?? false, version: module?.version }];
  })));
  game.modules.get(MODULE_ID).api = {
    getShieldData,
    getEquippedShield,
    configureShield,
    openShieldMenu,
    requestBlock: manualShieldBlock,
    repairShield,
    openRepairDialog,
    rollShieldBash,
    takeCoverWithTowerShield
  };
  game.pf2eShieldAction = game.modules.get(MODULE_ID).api;
});

Hooks.on("dnd5e.preApplyDamage", onPreApplyDamage);
// CAT регистрирует обработчики в ready асинхронно; ставим блок после его модификаторов.
Hooks.on("catReady", installMidiIntegration);
// RollComplete вызывается после расчёта всех целей и ожидаемых preTargetDamageApplication.
Hooks.on("midi-qol.RollComplete", releaseMidiDamageDisplay);
Hooks.on("midi-qol.preDamageRoll", workflow => {
  if (midiDamageDisplays.get(workflow)?.phase === "released") midiDamageDisplays.delete(workflow);
});
Hooks.on("tidy5e-sheet.ready", installTidyShieldTab);
Hooks.on("updateCombat", clearTowerCoverAtTurnStart);
Hooks.on("renderItemSheet", addSheetButton);
Hooks.on("renderActorSheet", addSheetButton);
Hooks.on("renderApplication", renderAnyApplication);
Hooks.on("renderApplicationV2", renderAnyApplication);
Hooks.on("renderItemSheet5e", renderShieldSheet);
Hooks.on("dnd5e.prepareSheetContext", prepareShieldSheetContext);
Hooks.on("updateItem", refreshShieldSheets);
Hooks.on("updateActor", refreshShieldSheets);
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
function presetValues(key) { return PRESETS[key] ?? shieldTemplates().find(entry => `template:${entry.id}` === key); }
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
  const result = { id: input.id || foundry.utils.randomID(), name: String(input.name ?? "").trim(), ...blockRules(input), ...bashValues(input) };
  if (!result.name || result.name.length > 100) throw new Error(t("Templates.Invalid"));
  for (const key of ["hardness", "maxHP", "brokenThreshold", "acBonus"]) {
    const value = Number(input[key]);
    if (!Number.isFinite(value) || value < (key === "maxHP" ? 1 : 0) || !Number.isInteger(value)) throw new Error(t("Templates.Invalid"));
    result[key] = value;
  }
  if (result.brokenThreshold > result.maxHP) throw new Error(t("Templates.Invalid"));
  return result;
}
async function editShieldTemplate(id, { templates = shieldTemplates(), persist = true, defaults = {} } = {}) {
  if (!game.user.isGM) return;
  const entry = templates.find(value => value.id === id) ?? { name: "", ...PRESETS.steel, ...defaults };
  const labels = { hardness: "Hardness", maxHP: "MaxHP", brokenThreshold: "BrokenThreshold", acBonus: "ACBonus" };
  const result = await dialogV2().wait({
    window: { title: t("Templates.Title") },
    position: { width: 460 },
    classes: ["dialog", `${MODULE_ID}-templates-dialog`, `${MODULE_ID}-template-editor`],
    content: `<section class="${MODULE_ID}-config"><label>${t("Templates.Name")} <input name="name" value="${esc(entry.name)}" maxlength="100" required></label>
      ${Object.entries(labels).map(([key, label]) => `<label>${t(`Config.${label}`)} <input name="${key}" type="number" step="1" min="${key === "maxHP" ? 1 : 0}" value="${entry[key]}" required></label>`).join("")}${blockRuleFields(entry)}${bashFields(entry)}</section>`,
    buttons: [{ action: "save", label: t("Common.Save"), callback: (_event, button) => ({ ...Object.fromEntries(["name", ...Object.keys(labels)].map(key => [key, button.form.elements[key].value])), ...readBlockRules(button.form), ...readBashFields(button.form) }) },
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
  const breaking = (!before.broken && after.broken) || (!before.destroyed && after.destroyed);
  const kind = breaking ? "break" : "damage";
  const src = setting(`${kind}Sound`);
  if (!setting(`${kind}SoundEnabled`) || !src) return;
  try { await foundry.audio.AudioHelper.play({ src, volume: clamp(number(setting(`${kind}SoundVolume`), 0.5), 0, 1), autoplay: true, loop: false }, true); }
  catch (error) { debug("Ошибка воспроизведения звука щита", error); }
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
