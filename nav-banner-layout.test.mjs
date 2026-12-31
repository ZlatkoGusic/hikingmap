import test from 'node:test';
import assert from 'node:assert/strict';
import { computeNavBannerLayout } from './js/ui/nav-banner-layout.js';

test('computeNavBannerLayout computes exact clearance height when Touch navigation banner is active', () => {
  const ped = computeNavBannerLayout({
    touchMode: true,
    glove: false,
    navOn: true,
    navVisible: true,
    navTop: 0,
    navHeight: 112.2
  });
  assert.deepEqual(ped, { active: true, bannerH: 113 });

  const car = computeNavBannerLayout({
    touchMode: true,
    glove: false,
    navOn: true,
    navVisible: true,
    navTop: 24,
    navHeight: 138.4
  });
  assert.deepEqual(car, { active: true, bannerH: 163 });
});

test('computeNavBannerLayout resets clearance to 0 when stopped, hidden, or in Glove Mode', () => {
  assert.deepEqual(computeNavBannerLayout({
    touchMode: true, glove: false, navOn: false, navVisible: false, navTop: 0, navHeight: 120
  }), { active: false, bannerH: 0 });

  assert.deepEqual(computeNavBannerLayout({
    touchMode: true, glove: true, navOn: true, navVisible: true, navTop: 0, navHeight: 120
  }), { active: false, bannerH: 0 });

  assert.deepEqual(computeNavBannerLayout({
    touchMode: false, glove: false, navOn: true, navVisible: true, navTop: 0, navHeight: 120
  }), { active: false, bannerH: 0 });

  assert.deepEqual(computeNavBannerLayout({
    touchMode: true, glove: false, navOn: true, navVisible: true, navTop: -5, navHeight: 0
  }), { active: false, bannerH: 0 });
});
