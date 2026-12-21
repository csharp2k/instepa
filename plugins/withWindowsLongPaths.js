const { withAppBuildGradle } = require('expo/config-plugins');

const MARKER = 'instepa-windows-long-paths';
const BLOCK = `
        // ${MARKER}: React Native codegen object paths can exceed
        // Windows' 260-character limit; capping CMAKE_OBJECT_PATH_MAX at 260
        // makes CMake hash-shorten any object path that would cross it
        // instead of handing ninja a path it refuses to stat.
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=260"
            }
        }
`;

/**
 * Insert the CMake object-path cap into android/app/build.gradle's
 * defaultConfig. Idempotent; returns the input unchanged if already applied
 * or if the expected anchor is missing (so a template change fails safe
 * rather than corrupting the generated file).
 */
function transformAppBuildGradle(contents) {
  if (contents.includes(MARKER)) return contents;
  const anchor = /(\n\s*buildConfigField "String", "REACT_NATIVE_RELEASE_LEVEL"[^\n]*\n)/;
  if (!anchor.test(contents)) return contents;
  return contents.replace(anchor, `$1${BLOCK}`);
}

function withWindowsLongPaths(config) {
  // Only Windows builds hit MAX_PATH; leave Linux/macOS (incl. EAS) untouched.
  if (process.platform !== 'win32') return config;
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language === 'groovy') {
      cfg.modResults.contents = transformAppBuildGradle(cfg.modResults.contents);
    }
    return cfg;
  });
}

module.exports = withWindowsLongPaths;
module.exports.transformAppBuildGradle = transformAppBuildGradle;
