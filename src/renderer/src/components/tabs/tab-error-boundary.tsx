// A page that throws while rendering takes down only its own tab: the tab
// strip, the sidebar and the other tabs keep working, and the tab offers a reload.
import { Component, type ReactNode } from 'react'
import { ArrowsRotate } from '@/components/icons'

import { Button } from '@/components/ui/button'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { t } from '@/i18n'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class TabErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error) {
    console.error('A tab’s page failed:', error)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="flex h-full flex-col items-center justify-center px-6">
        <Alert variant="destructive" className="max-w-lg flex-col items-center text-center">
          <AlertTitle className="text-sm font-medium text-foreground">{t('This page hit an error.')}</AlertTitle>
          <AlertDescription className="max-w-md text-sm text-muted-foreground">{error.message}</AlertDescription>
          <div className="mt-3 flex justify-center">
        <Button variant="outline" size="sm" onClick={() => this.setState({ error: null })}>
          <ArrowsRotate data-icon="inline-start" />
          {t('Reload page')}
        </Button>
          </div>
        </Alert>
      </div>
    )
  }
}
