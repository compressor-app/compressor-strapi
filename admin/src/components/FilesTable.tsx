import {
  Avatar,
  Box,
  Button,
  EmptyStateLayout,
  Flex,
  SingleSelect,
  SingleSelectOption,
  Status as StatusBadge,
  Table,
  Tbody,
  Td,
  Th,
  Thead,
  Tr,
  Typography,
  VisuallyHidden,
} from '@strapi/design-system';
import { File } from '@strapi/icons';
import { Pagination } from '@strapi/strapi/admin';

import type { FilePage, FileRow } from '../types';

import { formatBytes, formatPercent } from '../utils/format';
import { type TextKey, useText } from '../utils/useText';

export const FILTERS = ['all', 'pending', 'compressed', 'unchanged', 'skipped', 'failed'] as const;

const VARIANTS = {
  compressed: 'success',
  failed: 'danger',
  pending: 'secondary',
  skipped: 'neutral',
  unchanged: 'primary',
} as const;

type Props = {
  busyId: number | null;
  canCompress: boolean;
  data: FilePage;
  filter: string;
  onCompress: (file: FileRow) => void;
  onFilter: (filter: string) => void;
};

export const FilesTable = ({ busyId, canCompress, data, filter, onCompress, onFilter }: Props) => {
  const t = useText();

  return (
    <Flex alignItems="stretch" direction="column" gap={4}>
      <Flex alignItems="flex-end" justifyContent="space-between">
        <Typography tag="h2" variant="delta">
          {t('files.title')}
        </Typography>
        <Box width="20rem">
          <SingleSelect
            aria-label={t('files.filter')}
            onChange={(value) => onFilter(String(value))}
            value={filter}
          >
            {FILTERS.map((name) => (
              <SingleSelectOption key={name} value={name}>
                {t((name === 'all' ? 'files.filter.all' : `status.${name}`) as TextKey)}
              </SingleSelectOption>
            ))}
          </SingleSelect>
        </Box>
      </Flex>

      {data.results.length === 0 ? (
        <EmptyStateLayout content={t('files.empty')} />
      ) : (
        <Table colCount={7} rowCount={data.results.length + 1}>
          <Thead>
            <Tr>
              {(['preview', 'name', 'status', 'before', 'after', 'saved'] as const).map((name) => (
                <Th key={name}>
                  <Typography textColor="neutral600" variant="sigma">
                    {t(`files.${name}`)}
                  </Typography>
                </Th>
              ))}
              <Th>
                <VisuallyHidden>{t('files.actions')}</VisuallyHidden>
              </Th>
            </Tr>
          </Thead>
          <Tbody>
            {data.results.map((file) => {
              const { record } = file;
              const status = record?.status ?? 'pending';

              return (
                <Tr key={file.id}>
                  <Td>
                    {file.thumbnail ? (
                      <Avatar.Item alt="" fallback=" " preview src={file.thumbnail} />
                    ) : (
                      <File fill="neutral500" />
                    )}
                  </Td>
                  <Td maxWidth="28rem">
                    <Typography ellipsis tag="p" textColor="neutral800">
                      {file.name}
                    </Typography>
                  </Td>
                  <Td maxWidth="28rem">
                    <Flex alignItems="flex-start" direction="column" gap={1}>
                      <StatusBadge size="S" variant={VARIANTS[status]}>
                        <Typography fontWeight="bold" tag="span" variant="pi">
                          {t(`status.${status}`)}
                        </Typography>
                      </StatusBadge>
                      {record?.error && (
                        <Typography
                          style={{ whiteSpace: 'normal' }}
                          textColor="neutral600"
                          variant="pi"
                        >
                          {record.error}
                        </Typography>
                      )}
                    </Flex>
                  </Td>
                  <Td>
                    <Typography textColor="neutral800">
                      {formatBytes(record?.originalSize ?? file.size)}
                    </Typography>
                  </Td>
                  <Td>
                    <Typography textColor="neutral800">
                      {formatBytes(record?.compressedSize ?? file.size)}
                    </Typography>
                  </Td>
                  <Td>
                    {record?.status === 'compressed' && (
                      <Flex alignItems="flex-start" direction="column">
                        <Typography textColor="neutral800">
                          {formatPercent(record.savedBytes ?? 0, record.totalBytes ?? 0)}
                        </Typography>
                        <Typography textColor="neutral600" variant="pi">
                          {t('files.formats', { count: record.files ?? 0 })}
                        </Typography>
                      </Flex>
                    )}
                  </Td>
                  <Td>
                    {canCompress &&
                      file.kind &&
                      status !== 'compressed' &&
                      status !== 'unchanged' && (
                        <Flex justifyContent="flex-end">
                          <Button
                            disabled={busyId !== null}
                            loading={busyId === file.id}
                            onClick={() => onCompress(file)}
                            size="S"
                            variant="tertiary"
                          >
                            {t(status === 'failed' ? 'files.retry' : 'files.compress')}
                          </Button>
                        </Flex>
                      )}
                  </Td>
                </Tr>
              );
            })}
          </Tbody>
        </Table>
      )}

      <Pagination.Root {...data.pagination}>
        <Pagination.PageSize />
        <Pagination.Links />
      </Pagination.Root>
    </Flex>
  );
};
