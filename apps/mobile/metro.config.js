const { getDefaultConfig } = require('expo/metro-config')
const path = require('path')

const projectRoot = __dirname
const monorepoRoot = path.resolve(projectRoot, '../..')
const mobileModules = path.resolve(projectRoot, 'node_modules')

const config = getDefaultConfig(projectRoot)

// 1. Watch all files within the monorepo (needed for shared packages)
config.watchFolders = [monorepoRoot]

// 2. ONLY look in mobile's node_modules first, then root for non-react packages
config.resolver.nodeModulesPaths = [
  mobileModules,
  path.resolve(monorepoRoot, 'node_modules'),
]

// 3. Map our monorepo packages
config.resolver.extraNodeModules = {
  '@galop/shared': path.resolve(monorepoRoot, 'packages/shared'),
  '@galop/supabase-client': path.resolve(monorepoRoot, 'packages/supabase-client'),
}

// 4. Block the root node_modules/react from being bundled.
// This forces ALL react imports to resolve from apps/mobile/node_modules/react (React 19)
// instead of the root node_modules/react (React 18 from the web app).
const rootReactPath = path.resolve(monorepoRoot, 'node_modules', 'react')
const escapedPath = rootReactPath.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&')
const blockList = config.resolver.blockList || []
const blockListArray = Array.isArray(blockList) ? blockList : [blockList].filter(Boolean)
blockListArray.push(new RegExp(`^${escapedPath}\\/.*$`))
config.resolver.blockList = blockListArray

module.exports = config
