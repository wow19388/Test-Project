const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const files = {'/':'index.html','/index.html':'index.html','/style.css':'style.css','/game.js':'game.js'};
const types = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8'};
const server = http.createServer((req,res) => {
  const file = files[new URL(req.url, 'http://localhost').pathname];
  if (!file) {res.writeHead(404);return res.end('Not found');}
  fs.readFile(path.join(__dirname,file),(error,data) => {
    if(error){res.writeHead(500);return res.end('Could not read file');}
    res.writeHead(200,{'Content-Type':types[path.extname(file)]});res.end(data);
  });
});
server.listen(Number(process.env.PORT)||3000,'127.0.0.1',()=>console.log('EVERWALK http://localhost:'+server.address().port));
server.on('error',error=>{console.error(error.message);process.exitCode=1;});
