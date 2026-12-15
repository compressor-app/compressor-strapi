import { Box, Button, Flex, Grid, Main, ProgressBar, Typography } from '@strapi/design-system';
import {
  Layouts,
  Page,
  useFetchClient,
  useNotification,
  useQueryParams,
  useRBAC,
} from '@strapi/strapi/admin';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { FilePage, FileRecord, FileRow, Overview, PendingResult } from '../types';

import { FilesTable } from '../components/FilesTable';
import { Notice } from '../components/Notice';
import { Stat } from '../components/Stat';
import { PLUGIN_ID } from '../pluginId';
import { formatBytes, formatPercent } from '../utils/format';
import { useText } from '../utils/useText';

const READ = [{ action: `plugin::${PLUGIN_ID}.read`, subject: null }];
const COMPRESS = { compress: [{ action: `plugin::${PLUGIN_ID}.compress`, subject: null }] };
const KINDS = ['image', 'document', 'audio', 'video'] as const;

type Progress = { done: number; failed: number; saved: number; total: number };
type Query = { page?: string; pageSize?: string; status?: string };

const errorMessage = (error: unknown): string | undefined =>
  (error as any)?.response?.data?.error?.message ?? (error as Error | undefined)?.message;

const Content = () => {
  const t = useText();
  const { get, post } = useFetchClient();
  const { toggleNotification } = useNotification();
  const { allowedActions } = useRBAC(COMPRESS);
  const [{ query }, setQuery] = useQueryParams<Query>({ page: '1', pageSize: '10', status: 'all' });
  const [overview, setOverview] = useState<Overview | null>(null);
  const [files, setFiles] = useState<FilePage | null>(null);
  const [failed, setFailed] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [stopping, setStopping] = useState(false);
  const stop = useRef(false);

  const { page = '1', pageSize = '10', status = 'all' } = query;

  const loadOverview = useCallback(async () => {
    const { data } = await get<Overview>(`/${PLUGIN_ID}/overview`);

    setOverview(data);
  }, [get]);

  const loadFiles = useCallback(async () => {
    const { data } = await get<FilePage>(`/${PLUGIN_ID}/files`, {
      params: { page, pageSize, status },
    });

    setFiles(data);
  }, [get, page, pageSize, status]);

  useEffect(() => {
    loadOverview().catch(() => setFailed(true));
  }, [loadOverview]);

  useEffect(() => {
    loadFiles().catch(() => setFailed(true));
  }, [loadFiles]);

  // Leaving the page ends the loop after the request that is running.
  useEffect(
    () => () => {
      stop.current = true;
    },
    [],
  );

  const reload = () => Promise.all([loadOverview(), loadFiles()]).catch(() => setFailed(true));

  const notifyError = (error: unknown) =>
    toggleNotification({ type: 'danger', message: errorMessage(error) ?? t('page.actionError') });

  const compressOne = async (file: FileRow) => {
    setBusyId(file.id);

    try {
      const { data } = await post<FileRecord>(`/${PLUGIN_ID}/files/${file.id}/compress`);

      if (data.status === 'compressed') {
        toggleNotification({
          type: 'success',
          message: t('files.compressed', { name: file.name, saved: formatBytes(data.savedBytes) }),
        });
      } else if (data.status === 'unchanged') {
        toggleNotification({ type: 'info', message: t('files.unchanged', { name: file.name }) });
      } else {
        toggleNotification({ type: 'danger', message: data.error ?? t('page.actionError') });
      }
    } catch (error) {
      notifyError(error);
    } finally {
      setBusyId(null);
      await reload();
    }
  };

  const compressAll = async () => {
    const state: Progress = {
      done: 0,
      failed: 0,
      saved: 0,
      total: overview?.totals.counts.pending ?? 0,
    };

    stop.current = false;
    setStopping(false);
    setProgress({ ...state });

    try {
      for (;;) {
        const { data } = await post<PendingResult>(`/${PLUGIN_ID}/compress-pending`, { limit: 2 });

        state.done += data.processed + data.failed;
        state.failed += data.failed;
        state.saved += data.savedBytes;
        setProgress({ ...state });

        if (data.stopped) throw new Error(data.stopped);
        if (data.remaining === 0 || data.processed + data.failed === 0 || stop.current) break;
      }

      toggleNotification({
        type: 'success',
        message: t('existing.done', { done: state.done, saved: formatBytes(state.saved) }),
      });
    } catch (error) {
      notifyError(error);
    } finally {
      setProgress(null);
      await reload();
    }
  };

  if (failed) return <Page.Error content={t('page.loadError')} />;
  if (!overview || !files) return <Page.Loading />;

  const { account, accountError, hasKey, settings, sizeOptimization, totals } = overview;
  const { pending } = totals.counts;
  const quota = account?.quota;

  return (
    <Main>
      <Page.Title>{t('plugin.name')}</Page.Title>
      <Layouts.Header subtitle={t('page.subtitle')} title={t('plugin.name')} />
      <Layouts.Content>
        <Flex alignItems="stretch" direction="column" gap={8} paddingBottom={10}>
          {(!hasKey || accountError || sizeOptimization) && (
            <Flex alignItems="stretch" direction="column" gap={3}>
              {!hasKey && (
                <Notice
                  text={t('key.missing.text')}
                  title={t('key.missing.title')}
                  variant="danger"
                />
              )}
              {accountError && (
                <Notice text={accountError} title={t('key.error.title')} variant="danger" />
              )}
              {sizeOptimization && settings.image && (
                <Notice
                  text={t('optimization.text')}
                  title={t('optimization.title')}
                  variant="primary"
                />
              )}
            </Flex>
          )}

          <Grid.Root gap={4}>
            <Grid.Item alignItems="stretch" col={3} direction="column" s={6} xs={12}>
              <Stat
                label={t('stat.saved')}
                note={
                  totals.totalBytes > 0
                    ? t('stat.saved.note', {
                        percent: formatPercent(totals.savedBytes, totals.totalBytes),
                      })
                    : undefined
                }
                value={formatBytes(totals.savedBytes)}
              />
            </Grid.Item>
            <Grid.Item alignItems="stretch" col={3} direction="column" s={6} xs={12}>
              <Stat
                label={t('stat.files')}
                note={t('stat.files.note', { total: totals.total })}
                value={String(totals.counts.compressed)}
              />
            </Grid.Item>
            <Grid.Item alignItems="stretch" col={3} direction="column" s={6} xs={12}>
              <Stat
                label={t('stat.quota')}
                note={
                  quota
                    ? quota.resets_at
                      ? t('stat.quota.reset', {
                          date: new Date(quota.resets_at * 1000).toLocaleDateString(),
                          limit: formatBytes(quota.limit),
                        })
                      : t('stat.quota.note', { limit: formatBytes(quota.limit) })
                    : account
                      ? t('stat.quota.usage')
                      : undefined
                }
                value={quota ? formatBytes(quota.remaining) : '-'}
              />
            </Grid.Item>
            <Grid.Item alignItems="stretch" col={3} direction="column" s={6} xs={12}>
              <Stat
                label={t('stat.key')}
                note={account ? `${account.key.prefix}...` : undefined}
                value={account ? account.key.name : t('stat.key.none')}
              />
            </Grid.Item>
          </Grid.Root>

          <Box background="neutral0" hasRadius padding={6} shadow="tableShadow">
            <Flex gap={6} justifyContent="space-between">
              <Flex alignItems="stretch" direction="column" flex="1" gap={2}>
                <Typography tag="h2" variant="delta">
                  {t('existing.title')}
                </Typography>
                <Typography textColor="neutral600">
                  {progress
                    ? t(progress.failed > 0 ? 'existing.progress.failed' : 'existing.progress', {
                        done: progress.done,
                        failed: progress.failed,
                        saved: formatBytes(progress.saved),
                        total: progress.total,
                      })
                    : pending > 0
                      ? t('existing.pending', { count: pending })
                      : t('existing.none')}
                </Typography>
                {progress && (
                  <ProgressBar
                    value={Math.round((progress.done / Math.max(progress.total, 1)) * 100)}
                  />
                )}
              </Flex>
              {allowedActions.canCompress &&
                (progress ? (
                  <Button
                    disabled={stopping}
                    onClick={() => {
                      stop.current = true;
                      setStopping(true);
                    }}
                    variant="tertiary"
                  >
                    {t(stopping ? 'existing.stopping' : 'existing.stop')}
                  </Button>
                ) : (
                  <Button
                    disabled={pending === 0 || !hasKey || Boolean(accountError) || busyId !== null}
                    onClick={() => void compressAll()}
                  >
                    {t('existing.start')}
                  </Button>
                ))}
            </Flex>
          </Box>

          <FilesTable
            busyId={progress ? -1 : busyId}
            canCompress={Boolean(allowedActions.canCompress) && hasKey}
            data={files}
            filter={status}
            onCompress={(file) => void compressOne(file)}
            onFilter={(value) => setQuery({ page: '1', status: value })}
          />

          <Flex alignItems="flex-start" direction="column" gap={2}>
            <Typography tag="h2" variant="delta">
              {t('settings.title')}
            </Typography>
            <Typography textColor="neutral600">
              {[
                t(settings.onUpload ? 'settings.upload.on' : 'settings.upload.off'),
                t(settings.responsiveFormats ? 'settings.formats.on' : 'settings.formats.off'),
                t('settings.levels', {
                  levels: KINDS.map(
                    (kind) => `${t(`kind.${kind}`)} ${settings[kind] || t('level.off')}`,
                  ).join(', '),
                }),
                t('settings.where'),
              ].join(' ')}
            </Typography>
          </Flex>
        </Flex>
      </Layouts.Content>
    </Main>
  );
};

const HomePage = () => (
  <Page.Protect permissions={READ}>
    <Content />
  </Page.Protect>
);

export default HomePage;
