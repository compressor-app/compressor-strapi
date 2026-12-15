import { execFileSync } from 'node:child_process';

/** The tests run the built plugin, the way an application loads it. */
export default () => {
  execFileSync('npx', ['strapi-plugin', 'build', '--silent'], { stdio: 'inherit' });
};
