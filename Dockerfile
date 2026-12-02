FROM node:latest

COPY . .
RUN npm i
RUN npm run build

EXPOSE 8070

ENTRYPOINT ["node", "index.js"]
