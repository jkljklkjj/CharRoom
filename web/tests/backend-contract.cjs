const path = require('node:path')

const clientOnly = process.env.CHARROOM_CLIENT_ONLY === '1'
const backend = path.resolve(__dirname, '../../../chat-room')
const backendGateway = path.join(backend, 'docker/nginx/nginx.conf.template')
const gatewayConfigs = [path.resolve(__dirname, '../nginx.conf')]
if (!clientOnly) gatewayConfigs.push(backendGateway)

const messageProto = clientOnly
  ? path.resolve(__dirname, '../src/proto/message.proto')
  : path.join(backend, 'src/main/proto/message.proto')

module.exports = { backendGateway, clientOnly, gatewayConfigs, messageProto }
