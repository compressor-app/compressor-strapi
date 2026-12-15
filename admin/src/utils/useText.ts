import { useCallback } from 'react';
import { useIntl } from 'react-intl';

import en from '../translations/en.json';
import { getTranslation } from './getTranslation';

export type TextKey = keyof typeof en;

/** Translates a text of this plugin, with English as the fallback. */
export const useText = () => {
  const { formatMessage } = useIntl();

  return useCallback(
    (id: TextKey, values?: Record<string, string | number>) =>
      formatMessage({ id: getTranslation(id), defaultMessage: en[id] }, values),
    [formatMessage],
  );
};
