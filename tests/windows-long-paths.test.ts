import { describe, expect, it } from 'vitest';
import plugin from '../plugins/withWindowsLongPaths.js';

const { transformAppBuildGradle } = plugin as unknown as {
  transformAppBuildGradle: (contents: string) => string;
};

const SAMPLE = `android {
    defaultConfig {
        applicationId 'com.instepa.app'
        versionName "1.0.0"
        buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL", "\\"stable\\""
    }
}
`;

describe('withWindowsLongPaths transform', () => {
  it('caps CMAKE_OBJECT_PATH_MAX at 260 inside defaultConfig', () => {
    const out = transformAppBuildGradle(SAMPLE);
    expect(out).toContain('arguments "-DCMAKE_OBJECT_PATH_MAX=260"');
    expect(out.indexOf('CMAKE_OBJECT_PATH_MAX')).toBeGreaterThan(
      out.indexOf('REACT_NATIVE_RELEASE_LEVEL'),
    );
    expect(out.indexOf('CMAKE_OBJECT_PATH_MAX')).toBeLessThan(out.indexOf('    }\n}'));
  });

  it('is idempotent', () => {
    const once = transformAppBuildGradle(SAMPLE);
    expect(transformAppBuildGradle(once)).toBe(once);
  });

  it('fails safe when the template anchor is missing', () => {
    const other = 'android { defaultConfig { } }\n';
    expect(transformAppBuildGradle(other)).toBe(other);
  });
});
