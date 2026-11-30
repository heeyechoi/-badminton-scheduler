// Dev-only offline test mode: open the dev server with `?local=1` to try things
// by hand without touching live Firebase (the dev server otherwise shares the
// production DB). The board lives only in this browser's localStorage under a
// separate key, so the regular local admin state is untouched too. In a
// production build import.meta.env.DEV is false, so this is always off.
export const LOCAL_MODE =
  import.meta.env.DEV && new URLSearchParams(window.location.search).has('local')

export const PERSIST_KEY = LOCAL_MODE ? 'badminton-scheduler-local' : 'badminton-scheduler'
export const LOCAL_REQUESTS_KEY = 'badminton-scheduler-local-requests'
export const LOCAL_REQUEST_LOG_KEY = 'badminton-scheduler-local-request-log'
