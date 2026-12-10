import { DEBRIS, ENDLESS, FISH, STAGES, TRAITS, UPGRADES } from './config.js';
import { ENDLESS_SECTIONS } from './logic/endless.js';
import { descentSpeed } from './logic/sim.js';
import { capacityForLevel, startDepthForLevel, upgradeCost } from './logic/upgrades.js';

const format = new Intl.NumberFormat('zh-TW');
const fishNames = new Map(FISH.map(({ id, name }) => [id, name]));
const byId = id => document.getElementById(id);

export function createUi(actions) {
  const sections = ['menu', 'paused', 'result'].map(byId);
  const pause = byId('pause-button');
  const start = byId('start');
  const nextStage = byId('next-stage');
  const retry = byId('retry');
  const stageSelect = byId('stage-select');
  const cashOut = byId('finish-endless');
  const brake = byId('pull-line');
  const runActions = byId('run-actions');
  const stage = byId('stage');
  const traitPickers = [byId('trait-menu'), byId('trait-result')];
  const resume = byId('resume');
  const status = byId('run-status');
  const events = byId('run-events');
  const upgrades = [...document.querySelectorAll('[data-upgrade]')];

  const traitOptions = [
    ['', '標準裝備'],
    ['guard', TRAITS.guard.name + ' · 擋第一個塑膠袋'],
    ['light', TRAITS.light.name + ' · 提升橫移速度'],
    ['heavy', TRAITS.heavy.name + ' · 加深起始位置'],
  ];
  for (const picker of traitPickers) {
    for (const [value, label] of traitOptions) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      picker.append(option);
    }
    picker.addEventListener('change', () => {
      for (const other of traitPickers) other.value = picker.value;
    });
  }
  start.addEventListener('click', () => {
    if (stageSelect.reportValidity()) actions.start('campaign', Number(stageSelect.value));
  });
  byId('start-endless').addEventListener('click', () => actions.start('endless'));
  retry.addEventListener('click', actions.retry);
  nextStage.addEventListener('click', actions.nextStage);
  cashOut.addEventListener('click', actions.cashOut);
  brake.addEventListener('click', actions.brake);
  resume.addEventListener('click', actions.togglePause);
  pause.addEventListener('click', actions.togglePause);
  document.querySelectorAll('[data-menu]').forEach(button => button.addEventListener('click', actions.menu));
  upgrades.forEach(button => button.addEventListener('click', () => actions.upgrade(button.dataset.upgrade)));

  function show(screen, focus, state) {
    for (const section of sections) section.hidden = section.id !== screen;
    pause.hidden = screen !== 'playing';
    stage.classList.toggle('run-layout', screen !== 'menu');
    runActions.hidden = pause.hidden;
    cashOut.hidden = pause.hidden || !state?.endless;
    brake.hidden = pause.hidden || state?.phase !== 'diving';
    status.hidden = pause.hidden;
    events.hidden = pause.hidden;
    if (pause.hidden) events.textContent = '';
    focus?.focus({ preventScroll: true });
  }

  function updateProfile(profile) {
    byId('best-score').textContent = format.format(profile.bestScore);
    byId('token-total').textContent = format.format(profile.tokens);
    for (const button of upgrades) {
      const hook = button.dataset.upgrade === 'hook';
      const level = hook ? profile.hookLevel : profile.sinkerLevel;
      const maxed = level >= UPGRADES.maxLevel;
      const cost = upgradeCost(level);
      button.disabled = maxed || profile.tokens < cost;
      button.querySelector('.level').textContent = 'Lv. ' + level;
      button.querySelector('.effect').textContent = hook
        ? '首關 ' + (STAGES[0].baseCapacity + level - 1) + ' 條／無盡 ' + capacityForLevel(level) + ' 條'
        : '起始深度 +' + startDepthForLevel(level) + ' m';
      button.querySelector('.cost').textContent = maxed ? '已滿級' : cost + ' 代幣';
    }
  }

  return {
    menu(profile, focus = true) {
      updateProfile(profile);
      byId('stage-picker').hidden = profile.unlockedStage === 1;
      stageSelect.max = profile.unlockedStage;
      byId('stage-range').textContent = '已解鎖至 ' + format.format(profile.unlockedStage);
      stageSelect.value = profile.unlockedStage;
      byId('upgrade-status').textContent = '';
      show('menu', focus ? start : null);
    },
    upgraded(profile, kind) {
      const button = upgrades.find(item => item.dataset.upgrade === kind);
      const hadFocus = document.activeElement === button;
      updateProfile(profile);
      if (hadFocus && button.disabled) start.focus({ preventScroll: true });
      const name = kind === 'hook' ? '魚鉤' : '沉錘';
      byId('upgrade-status').textContent = name + '已升級。目前有 ' + format.format(profile.tokens) + ' 代幣。';
    },
    paused: () => show('paused', resume),
    selectedTrait: () => traitPickers[0].value || null,
    playing: state => show('playing', pause, state),
    updateRun(state, stepEvents = []) {
      const duringDive = state.phase === 'diving';
      const hadBrakeFocus = document.activeElement === brake;
      brake.hidden = !duringDive;
      brake.disabled = state.brakeUsed;
      brake.textContent = state.brakeUsed ? '拉線已用' : '緊急拉線';
      if (hadBrakeFocus && (brake.hidden || brake.disabled)) pause.focus({ preventScroll: true });
      const goal = state.requiredKind ? '，含 1 條' + fishNames.get(state.requiredKind) : '';
      const modeStatus = state.endless
        ? '無盡模式，' + ENDLESS_SECTIONS[state.endless.section.kind] + '，已入袋 ' + state.endless.bankedTotal
          + ' 條，剩餘容錯 ' + (ENDLESS.hitLimit - state.endless.hits) + ' 次。'
        : '第 ' + state.stage + ' 關，目標 ' + state.target + ' 條' + goal + '。';
      status.textContent = modeStatus + (state.phase === 'diving' ? '下潛中' : '收鉤中')
        + '，已鉤 ' + state.caught.length + '／' + state.capacity
        + '，分數 ' + state.score + '，深度 ' + Math.floor(state.hook.depth) + ' 公尺。'
        + (duringDive ? '下潛速度 ' + Math.round(descentSpeed(state)) + ' 公尺每秒。' : '')
        + (state.bagTime > 0 ? '塑膠袋暫占一格。' : '')
        + (state.netTime > 0 ? '漁網纏身，橫移減速。' : '');
      const messages = [];
      for (const event of stepEvents) {
        if (event.type === 'catch') messages.push('釣到' + fishNames.get(event.kind) + '，加 ' + event.gained + ' 分');
        if (event.type === 'bank') messages.push('魚鉤已清空，已入袋 ' + event.total + ' 條，繼續下潛');
        if (event.type === 'section') messages.push(event.kind === 'safe'
          ? '進入安全區，可以收竿或繼續下潛'
          : '第 ' + event.wave + ' 波，' + ENDLESS_SECTIONS[event.kind]);
        if (event.type === 'brake') messages.push('緊急拉線，短暫減速');
        if (event.type === 'guard') messages.push('防纏魚鉤甩開塑膠袋');
        if (event.type === 'debris') messages.push('碰到' + DEBRIS[event.kind].name);
        if (event.type === 'hit') messages.push('碰到海膽，扣 ' + event.amount + ' 分');
        if (event.type === 'reel') messages.push(event.reason === 'full' ? '魚鉤已滿，開始收鉤' : '已到達海底，開始收鉤');
      }
      if (messages.length) events.textContent = messages.join('。');
    },
    result(result) {
      const campaign = result.campaign;
      const summary = byId('result-summary');
      byId('result-title').textContent = campaign ? '第 ' + campaign.stage + ' 關結算' : '無盡模式結算';
      if (campaign) {
        const outcome = campaign.cleared ? '達標' : '未達標';
        const goal = campaign.requiredKind ? '，含 ' + fishNames.get(campaign.requiredKind) + ' ' + campaign.objectiveCaught + '／1' : '';
        summary.textContent = outcome + ' · 本關目標 ' + campaign.target + ' 條' + goal;
      } else {
        summary.textContent = (result.forced ? '撞上海膽 3 次 · ' : '') + '最深 ' + format.format(result.maxDepth) + ' 公尺';
      }
      summary.hidden = false;
      nextStage.hidden = !campaign?.nextStage;
      retry.classList.toggle('primary', nextStage.hidden);
      retry.classList.toggle('secondary', !nextStage.hidden);
      byId('result-score').textContent = format.format(result.score);
      byId('result-penalties').textContent = format.format(result.penalties);
      byId('result-tokens').textContent = format.format(result.tokens);
      byId('caught-total').textContent = result.caughtTotal + ' 條';
      byId('new-best').hidden = !result.isNewBest;
      byId('no-catch').hidden = result.caughtTotal > 0;
      byId('caught-list').replaceChildren(...result.caught.map(({ kind, count }) => {
        const item = document.createElement('li');
        const name = document.createElement('span');
        const quantity = document.createElement('span');
        name.textContent = fishNames.get(kind);
        quantity.textContent = '×' + count;
        item.append(name, quantity);
        return item;
      }));
      show('result', byId('result-title'));
    },
  };
}

