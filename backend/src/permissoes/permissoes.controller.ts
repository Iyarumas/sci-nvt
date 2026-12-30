import { Body, Controller, Get, Put, Req, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { MudancaFuncao, MudancaUsuario, PermissoesService } from './permissoes.service';

function usuarioDa(request: Request) {
  if (!request.authUser) throw new UnauthorizedException('Autenticação necessária.');
  return request.authUser;
}

@Controller('permissoes')
export class PermissoesController {
  constructor(private readonly permissoes: PermissoesService) {}

  /** Grade completa, usuários e exceções (só administrador). */
  @Get()
  listar(@Req() request: Request) {
    return this.permissoes.listar(usuarioDa(request));
  }

  /** O que o usuário logado pode fazer em cada ação. */
  @Get('minhas')
  minhas(@Req() request: Request) {
    return this.permissoes.minhas(usuarioDa(request));
  }

  /** O menu e a tela do DDS perguntam se o usuário logado pode entrar. */
  @Get('dds')
  dds(@Req() request: Request) {
    return this.permissoes.acessoDds(usuarioDa(request));
  }

  /** Quem está liberado no DDS (só o desenvolvedor vê e muda). */
  @Get('dds/usuarios')
  usuariosDds(@Req() request: Request) {
    return this.permissoes.usuariosDds(usuarioDa(request));
  }

  @Put('dds/usuarios')
  liberarDds(@Body() body: { usuarioId?: string; liberado?: boolean }, @Req() request: Request) {
    return this.permissoes.liberarDds(usuarioDa(request), String(body.usuarioId ?? ''), body.liberado === true);
  }

  @Put()
  salvar(@Body() body: { funcoes?: MudancaFuncao[]; usuarios?: MudancaUsuario[] }, @Req() request: Request) {
    return this.permissoes.salvar(usuarioDa(request), body.funcoes ?? [], body.usuarios ?? []);
  }
}
