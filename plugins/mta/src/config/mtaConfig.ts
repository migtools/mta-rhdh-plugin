/**
 * The MTA configuration contract.
 *
 * Deployment values (the Dev Spaces dashboard URL, the support contact, and
 * persona group entity refs) come from app-config under `mta`, so a deployment
 * changes them without a rebuild. Plain TypeScript on purpose: no React and no
 * CSS, so the reader can be unit tested.
 */

import { safeWebHref } from '../repository';
import {
  KubernetesValidatorFunctions,
  parseEntityRef,
  stringifyEntityRef,
} from '@backstage/catalog-model';

export const DEFAULT_ARCHITECT_GROUP = 'group:default/mta-architects';
export const DEFAULT_DEVELOPER_GROUP = 'group:default/mta-developers';

/** Values the plugin reads from the `mta` section of app-config. */
export interface MtaConfig {
  /** Dev Spaces dashboard URL. Undefined when the deployment has none. */
  devSpacesUrl?: string;
  /** Support contact name shown on a failure. Undefined when not set. */
  supportName?: string;
  /** Support contact email shown on a failure. Undefined when not set. */
  supportEmail?: string;
  /** Catalog group entity ref for the architect persona. Undefined when not set. */
  architectGroup?: string;
  /** Catalog group entity ref for the developer persona. Undefined when not set. */
  developerGroup?: string;
}

/**
 * The subset of a config reader this module needs. Keeping it structural means
 * the reader can be the host ConfigApi or a plain fixture.
 */
export interface MtaConfigReader {
  getOptionalString(key: string): string | undefined;
}

const CONFIG_PREFIX = 'mta';

function readString(reader: MtaConfigReader, key: string): string | undefined {
  try {
    const value = reader.getOptionalString(`${CONFIG_PREFIX}.${key}`);
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  } catch {
    // A value of the wrong type is treated as missing, not fatal.
    return undefined;
  }
}

// The RFC 5322 dot-atom characters that RFC 6068 allows literally in a
// `mailto:` recipient, so the address needs no encoding in the link.
const LOCAL_ATOM = "[A-Za-z0-9!$'*+_~-]+";
// One DNS label: letters, digits and inner hyphens, at most 63 characters.
const DOMAIN_LABEL = '[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';
const EMAIL_PATTERN = new RegExp(
  `^${LOCAL_ATOM}(?:\\.${LOCAL_ATOM})*@${DOMAIN_LABEL}(?:\\.${DOMAIN_LABEL})+$`,
);

/**
 * A support address must be one plain address with a dotted ASCII host name.
 * Anything else counts as not configured and never becomes a `mailto:` target.
 */
function safeEmail(email: string | undefined): string | undefined {
  if (!email) return undefined;
  return EMAIL_PATTERN.test(email) ? email : undefined;
}

/**
 * A persona group must resolve to a catalog Group entity ref (full ref or
 * shorthand without whitespace). Wrong kinds or malformed refs count as not
 * configured.
 */
function safeGroupEntityRef(value: string | undefined): string | undefined {
  if (!value || /\s/.test(value)) return undefined;
  try {
    const parsed = parseEntityRef(value, {
      defaultKind: 'group',
      defaultNamespace: 'default',
    });
    if (parsed.kind.toLowerCase() !== 'group') return undefined;
    const namespace = parsed.namespace.toLowerCase();
    const name = parsed.name.toLowerCase();
    if (
      !KubernetesValidatorFunctions.isValidNamespace(namespace) ||
      !KubernetesValidatorFunctions.isValidObjectName(name)
    ) {
      return undefined;
    }
    return stringifyEntityRef({
      kind: 'group',
      namespace,
      name,
    });
  } catch {
    return undefined;
  }
}

/**
 * Resolve the app-config values. There are deliberately no defaults: a
 * deployment that sets nothing shows no external links and no support contact.
 */
export function readMtaConfig(reader: MtaConfigReader | undefined): MtaConfig {
  const config: MtaConfig = {};
  if (!reader) return config;

  // An invalid URL counts as not configured, so the UI never links to it.
  const devSpacesUrl = safeWebHref(readString(reader, 'devSpaces.url'));
  if (devSpacesUrl) config.devSpacesUrl = devSpacesUrl;
  const supportName = readString(reader, 'support.name');
  if (supportName) config.supportName = supportName;
  const supportEmail = safeEmail(readString(reader, 'support.email'));
  if (supportEmail) config.supportEmail = supportEmail;
  const architectGroup = safeGroupEntityRef(
    readString(reader, 'groups.architect'),
  );
  if (architectGroup) config.architectGroup = architectGroup;
  const developerGroup = safeGroupEntityRef(
    readString(reader, 'groups.developer'),
  );
  if (developerGroup) config.developerGroup = developerGroup;

  return config;
}
