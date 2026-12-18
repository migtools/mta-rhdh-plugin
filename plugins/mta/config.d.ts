export interface Config {
  mta?: {
    devSpaces?: {
      /** Dev Spaces dashboard URL, for example https://devspaces.apps.example.com. @visibility frontend */
      url?: string;
    };
    support?: {
      /** Support contact name shown on the failed task screen. @visibility frontend */
      name?: string;
      /** Support contact email shown on the failed task screen. @visibility frontend */
      email?: string;
    };
    groups?: {
      /** Catalog group entity ref (or group name in the default namespace) for the architect persona. Defaults to group:default/mta-architects. @visibility frontend */
      architect?: string;
      /** Catalog group entity ref (or group name in the default namespace) for the developer persona. Defaults to group:default/mta-developers. @visibility frontend */
      developer?: string;
    };
  };
}
