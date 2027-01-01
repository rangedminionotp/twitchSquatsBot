import copy from '../../resourceProvider/console/ConsoleTopbar.js';
import {consoleLinks} from '../../shared/navigation/navigation.js';

export function LegacyConsoleLink() {
  return <a className="btn btn-text react-legacy-link" href={consoleLinks.legacy}>{copy.legacyLink}</a>;
}
