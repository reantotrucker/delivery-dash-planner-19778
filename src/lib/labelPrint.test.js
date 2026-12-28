import {describe,expect,test} from 'bun:test';
import { validPrintPages, canFinishPrint } from '../../supabase/functions/_shared/labelPrint.ts';
const png = (w=800,h=400) => { const b=Buffer.alloc(24);Buffer.from('\x89PNG\r\n\x1a\n','binary').copy(b);b.write('IHDR',12);b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return 'data:image/png;base64,'+b.toString('base64'); };
describe('fila da impressora',()=>{
 test('aceita etiquetas 100x50 e várias cópias',()=>expect(validPrintPages([png(),png()])).toBe(true));
 test('rejeita conteúdo que não é imagem e imagens grandes',()=>{expect(validPrintPages(['texto'])).toBe(false);expect(validPrintPages(['data:image/png;base64,SGVsbG8='])).toBe(false);expect(validPrintPages([png(2000)])).toBe(false);expect(validPrintPages([])).toBe(false);});
 test('mantém até 999 etiquetas',()=>{expect(validPrintPages(Array(999).fill(png()))).toBe(true);expect(validPrintPages(Array(1000).fill(png()))).toBe(false);});
 test('só o computador que retirou a etiqueta finaliza',()=>{expect(canFinishPrint('printing','pc1','pc1')).toBe(true);expect(canFinishPrint('printing','pc1','pc2')).toBe(false);});
 test('uma etiqueta enviada não imprime novamente',()=>{for(const s of ['queued','submitted','failed','uncertain','cancelled']) expect(canFinishPrint(s,'pc1','pc1')).toBe(false);});
});
