import { useIsDarkMode } from '@/components/markdown/useIsDarkMode';

import logoLight from '@/assets/handdrawn/sign-light.svg';
import logoDark from '@/assets/handdrawn/sign-dark.svg';

export { logoLight, logoDark };

export function useBrandLogo(): string {
  return useIsDarkMode() ? logoDark : logoLight;
}
