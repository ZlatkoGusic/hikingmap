// ViaPeak — Multi-model weather hourly ensemble aggregation & Glove Mode weather navigation
import { WEATHER_MODELS } from './constants.js';

function wxValidNum(arr, idx) {
  if (!Array.isArray(arr) || idx < 0 || idx >= arr.length) return null;
  const v = arr[idx];
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Aggregates one hourly slot across Open-Meteo models (ICON, ECMWF, ALADIN)
 * or extracts a single chosen model, preserving safety-first max gusts and
 * max weather_code consensus plus circular vector mean for wind direction.
 */
export function aggregateWeatherHour(hourly, idx, model) {
  const sel = model || 'prosjek';
  const isSingle = sel !== 'prosjek';

  const readScalar = (base) => {
    if (isSingle) {
      const direct = wxValidNum(hourly && hourly[base + '_' + sel], idx);
      if (direct !== null) return direct;
      return null;
    }
    let sum = 0, cnt = 0;
    for (let i = 0; i < WEATHER_MODELS.length; i++) {
      const v = wxValidNum(hourly && hourly[base + '_' + WEATHER_MODELS[i]], idx);
      if (v !== null) { sum += v; cnt++; }
    }
    if (cnt > 0) return sum / cnt;
    return wxValidNum(hourly && hourly[base], idx);
  };

  const readWindDir = () => {
    if (isSingle) {
      const direct = wxValidNum(hourly && hourly['wind_direction_10m_' + sel], idx);
      return direct !== null ? direct : 0;
    }
    let sx = 0, sy = 0, cnt = 0;
    for (let i = 0; i < WEATHER_MODELS.length; i++) {
      const v = wxValidNum(hourly && hourly['wind_direction_10m_' + WEATHER_MODELS[i]], idx);
      if (v !== null) {
        const rad = (v * Math.PI) / 180;
        sx += Math.cos(rad);
        sy += Math.sin(rad);
        cnt++;
      }
    }
    if (cnt === 0) {
      const fb = wxValidNum(hourly && hourly.wind_direction_10m, idx);
      return fb !== null ? fb : 0;
    }
    let deg = (Math.atan2(sy / cnt, sx / cnt) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  };

  const readGusts = (windSpeed) => {
    if (isSingle) {
      const direct = wxValidNum(hourly && hourly['wind_gusts_10m_' + sel], idx);
      if (direct !== null) return direct;
      return windSpeed !== null ? windSpeed * 1.45 + 2 : 0;
    }
    let maxG = -Infinity;
    for (let i = 0; i < WEATHER_MODELS.length; i++) {
      const v = wxValidNum(hourly && hourly['wind_gusts_10m_' + WEATHER_MODELS[i]], idx);
      if (v !== null && v > maxG) maxG = v;
    }
    if (maxG > -Infinity) return maxG;
    const fb = wxValidNum(hourly && hourly.wind_gusts_10m, idx);
    if (fb !== null) return fb;
    return windSpeed !== null ? windSpeed * 1.45 + 2 : 0;
  };

  const readCode = () => {
    if (isSingle) {
      const direct = wxValidNum(hourly && hourly['weather_code_' + sel], idx);
      return direct !== null ? direct : 0;
    }
    let maxC = -Infinity;
    for (let i = 0; i < WEATHER_MODELS.length; i++) {
      const v = wxValidNum(hourly && hourly['weather_code_' + WEATHER_MODELS[i]], idx);
      if (v !== null && v > maxC) maxC = v;
    }
    if (maxC > -Infinity) return maxC;
    const fb = wxValidNum(hourly && hourly.weather_code, idx);
    return fb !== null ? fb : 0;
  };

  const temp = readScalar('temperature_2m');
  const feels = readScalar('apparent_temperature');
  const pop = readScalar('precipitation_probability');
  const mm = readScalar('precipitation');
  const wind = readScalar('wind_speed_10m');
  const gusts = readGusts(wind);
  const windDir = readWindDir();
  const pressure = readScalar('pressure_msl');
  const cloud = readScalar('cloud_cover');
  const code = readCode();

  return {
    temp,
    feels: feels !== null ? feels : temp,
    pop: pop !== null ? Math.min(100, Math.max(0, pop)) : 0,
    mm: mm !== null ? Math.max(0, mm) : 0,
    wind: wind !== null ? wind : 0,
    gusts: gusts !== null ? gusts : 0,
    windDir,
    pressure: pressure !== null ? pressure : 1015,
    cloud,
    code,
    hasData: temp !== null
  };
}

/**
 * Pure D-pad navigation state machine for Glove Mode inside the 5-day weather sheet.
 * Two zones: 'chart' (scrub hours left/right, OK resets to now) and
 * 'models' (select among 4 models left/right, OK applies selected model).
 */
export function stepGloveWeatherNav(state, key, opts) {
  const hourCount = Math.max(1, Number(opts && opts.hourCount) || 120);
  const modelCount = Math.max(1, Number(opts && opts.modelCount) || 4);
  const nowIdx = Math.max(0, Math.min(hourCount - 1, Number(opts && opts.nowIdx) || 0));
  const step = Number(opts && opts.fast) ? 3 : 1;

  let zone = (state && state.zone) === 'models' ? 'models' : 'chart';
  let hourIdx = Math.max(0, Math.min(hourCount - 1, Number(state && state.hourIdx) || 0));
  let modelFocus = Math.max(0, Math.min(modelCount - 1, Number(state && state.modelFocus) || 0));

  if (key === 'up') {
    zone = zone === 'models' ? 'chart' : 'models';
    return { action: 'focus', zone, hourIdx, modelFocus };
  }
  if (key === 'down') {
    zone = zone === 'chart' ? 'models' : 'chart';
    return { action: 'focus', zone, hourIdx, modelFocus };
  }
  if (zone === 'chart') {
    if (key === 'left') {
      hourIdx = Math.max(0, hourIdx - step);
      return { action: 'hour', zone, hourIdx, modelFocus };
    }
    if (key === 'right') {
      hourIdx = Math.min(hourCount - 1, hourIdx + step);
      return { action: 'hour', zone, hourIdx, modelFocus };
    }
    if (key === 'ok') {
      hourIdx = nowIdx;
      return { action: 'reset_now', zone, hourIdx, modelFocus };
    }
  } else {
    if (key === 'left') {
      modelFocus = (modelFocus - 1 + modelCount) % modelCount;
      return { action: 'focus', zone, hourIdx, modelFocus };
    }
    if (key === 'right') {
      modelFocus = (modelFocus + 1) % modelCount;
      return { action: 'focus', zone, hourIdx, modelFocus };
    }
    if (key === 'ok') {
      return { action: 'select_model', zone, hourIdx, modelFocus };
    }
  }
  return { action: 'none', zone, hourIdx, modelFocus };
}
