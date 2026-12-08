import type { Action, KetoneBand, Profile } from './types';

/**
 * Pump-specific sick day steps for hybrid closed-loop (auto mode) pumps.
 * Source: NDSS "Clinical guiding principles for sick day management", v4.1.0 June 2025,
 * Appendix 3 (Medtronic 780G, Tandem t:slim X2 Control-IQ, Ypsopump CamAPS FX, Omnipod 5).
 * Menu paths are copied from that guide. Tandem Mobi is not in the guide, so no menu path is given.
 */
export interface PumpGuide {
  /** Name of the automation, e.g. "SmartGuard". */
  auto: string;
  hypoCarbs: string;
  /** Glucose staying low, no ketones. */
  stayingLow: Action;
  /** Glucose above 13 (Ypso: 15) for 2+ hours, no ketones. */
  highNoKetones: Action;
  /** What to do with the automation when ketones are present. */
  ketones: (kb: Exclude<KetoneBand, 'none' | 'unknown'>) => Action;
  /** When to turn the automation back on. */
  backOn: (kb: Exclude<KetoneBand, 'none' | 'unknown'>) => Action;
  /** Temp basal menu path, once the automation is off. */
  tempBasalPath?: string;
}

const TANDEM = (auto: string, paths: boolean): PumpGuide => ({
  auto,
  hypoCarbs: '8–10 g',
  stayingLow: {
    icon: 'basal',
    text: 'Staying low? Turn on Exercise activity',
    detail: paths ? 'Options > Activity > Exercise.' : undefined,
  },
  highNoKetones: {
    icon: 'change',
    text: 'Above 13 for 2+ hours?',
    detail: `Change cartridge and set. Then switch to your sick day profile, or turn off ${auto} and set a temp rate of 110–120%.`,
  },
  ketones: () => ({
    icon: 'basal',
    text: `Switch to your sick day profile or turn off ${auto}`,
    detail: paths
      ? 'Options > My Pump > Control IQ. Temp Rate only shows when Control IQ is off.'
      : 'Temp rate only works with it off.',
  }),
  backOn: () => ({
    icon: 'repeat',
    text: `Turn ${auto} back on when glucose is back in range`,
    detail: 'Or switch back to your usual profile.',
  }),
  tempBasalPath: paths ? 'Options > Activity > Temp Rate' : undefined,
});

const GUIDES: Record<string, PumpGuide> = {
  'Medtronic MiniMed 780G': {
    auto: 'SmartGuard',
    hypoCarbs: '8–10 g',
    stayingLow: {
      icon: 'basal',
      text: 'Staying low? Turn on Temp Target',
      detail: 'Keep it on until glucose is above 10.',
    },
    highNoKetones: {
      icon: 'change',
      text: 'Above 13 for 2+ hours?',
      detail: 'Change cartridge and set. Then turn off SmartGuard and set temp basal 130–150%.',
    },
    ketones: () => ({
      icon: 'basal',
      text: 'Turn off SmartGuard',
      detail: 'Home Screen > SmartGuard > SmartGuard on/off.',
    }),
    backOn: () => ({ icon: 'repeat', text: 'Turn SmartGuard back on when ketones are below 0.6' }),
    tempBasalPath: 'Home Screen > Insulin > Basal > Temp Basal',
  },
  'Tandem t:slim X2': TANDEM('Control-IQ', true),
  'Tandem Mobi': TANDEM('Control-IQ+', false),
  'Omnipod 5': {
    auto: 'Automated Mode',
    hypoCarbs: '8–10 g',
    stayingLow: {
      icon: 'basal',
      text: 'Staying low? Turn on Activity',
      detail: 'Keep it on until glucose is above 10.',
    },
    highNoKetones: {
      icon: 'change',
      text: 'Above 13 for 2+ hours?',
      detail: 'Change the pod. Then switch to Manual Mode and set temp basal 130–150%.',
    },
    ketones: () => ({
      icon: 'basal',
      text: 'Switch to Manual Mode',
      detail: 'Home Screen > Switch Mode > Manual Mode.',
    }),
    backOn: () => ({ icon: 'repeat', text: 'Back to Automated Mode when ketones are below 0.6' }),
    tempBasalPath: 'Menu > Temp Basal',
  },
  'Ypsomed mylife YpsoPump': {
    auto: 'Auto Mode (CamAPS FX)',
    hypoCarbs: '5–10 g',
    stayingLow: {
      icon: 'basal',
      text: 'Staying low? Turn on Ease-off',
      detail: 'In the app, bottom right. Keep it on until glucose is above 10.',
    },
    highNoKetones: {
      icon: 'basal',
      text: 'Above 15 for 2+ hours?',
      detail: 'Change cartridge and set, then turn on Boost (bottom left in the app).',
    },
    ketones: (kb) =>
      kb === 'small'
        ? { icon: 'basal', text: 'Turn on Boost', detail: 'Bottom left in the app. Keep Auto Mode on.' }
        : { icon: 'basal', text: 'Turn off Auto Mode', detail: 'Auto Mode switch, bottom right in the app.' },
    backOn: (kb) =>
      kb === 'small'
        ? { icon: 'repeat', text: 'Turn off Boost when ketones are below 0.6' }
        : { icon: 'repeat', text: 'Turn Auto Mode back on when ketones are below 1.5' },
  },
};

/** The guide for this profile, or a generic one for auto mode on an unlisted pump. Null if not in auto mode. */
export function pumpGuide(p: Profile): PumpGuide | null {
  if (p.method !== 'pump' || !p.hybridClosedLoop || !HAS_AUTO_MODE.has(p.pumpModel)) return null;
  return (
    GUIDES[p.pumpModel] ?? {
      auto: 'auto mode',
      hypoCarbs: '8–10 g',
      stayingLow: { icon: 'basal', text: 'Staying low? Use your pump’s activity or exercise setting' },
      highNoKetones: {
        icon: 'change',
        text: 'Above 13 for 2+ hours?',
        detail: 'Change the set. Then turn off auto mode and raise basal (temp basal 130–150%).',
      },
      ketones: () => ({ icon: 'basal', text: 'Turn off auto mode', detail: 'Switch the pump to manual mode.' }),
      backOn: () => ({ icon: 'repeat', text: 'Turn auto mode back on when ketones are below 0.6' }),
    }
  );
}

/** Pumps that have an auto mode (the Auto mode switch only shows for these and "Other"). */
export const HAS_AUTO_MODE = new Set([...Object.keys(GUIDES), 'Other', '']);
