// The strip across the top of the page: the window's drag handle, clear of the
// window controls. The sidebar's rail has the button that opens the sidebar.
const isMac = window.connect.platform === 'darwin'

export function WindowBar() {
  return <div className="window-bar shell-window-bar app-drag relative z-10 shrink-0" data-platform={isMac ? 'mac' : 'other'} />
}
