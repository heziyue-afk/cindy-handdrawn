import {mountPage} from '../../ui-page/harness';
import {LoginHandoffProvider} from '../../../src/renderer/contexts/LoginHandoffContext';
import {LoginBrandStage} from '../../../src/renderer/components/login/LoginBrandStage';
void mountPage({render:()=> <LoginHandoffProvider target="splash"><LoginBrandStage/></LoginHandoffProvider>});
